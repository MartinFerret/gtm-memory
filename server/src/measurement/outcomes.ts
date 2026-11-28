import type pg from 'pg';
import { matchApproach } from '../decision/approach.ts';
import type { Environment } from '../environment.ts';
import { EnvironmentMismatchError } from '../environment.ts';
import { audit } from '../execution/audit.ts';
import { currentFacts } from '../memory/facts.ts';
import type { Clock } from '../ports/clock.ts';
import type { OutcomeObserver } from '../ports/outcome-observer.ts';
import { tracer } from '../telemetry.ts';

export const OUTCOME_WINDOWS = [7, 30] as const;
const DAY = 86_400_000;

/**
 * Starts the outcome clock of an account at its first outbound contact, in either arm, and
 * plans its checks at 7 and 30 days. The first date is kept: later contacts do not move it.
 */
export async function recordFirstOutbound(deps: { db: pg.Pool; clock: Clock }, input: { accountId: string; at: Date }): Promise<void> {
  const client = await deps.db.connect();
  try {
    await client.query('begin');
    const updated = await client.query(
      'update account set first_outbound_at = $2 where id = $1 and first_outbound_at is null',
      [input.accountId, input.at],
    );
    if (updated.rowCount === 0) {
      await client.query('rollback');
      return;
    }
    const approach = await matchApproach(client, await currentFacts(client, input.accountId));
    const proposal = (
      await client.query<{ id: string }>(
        `select id from proposal where account_id = $1 and status = 'verified' order by (action_type = 'create_deal') desc, created_at desc limit 1`,
        [input.accountId],
      )
    ).rows[0];
    for (const days of OUTCOME_WINDOWS) {
      await client.query(
        `insert into outcome_check (account_id, window_days, approach_id, proposal_id, due_at, created_at)
         values ($1, $2, $3, $4, $5, $6) on conflict (account_id, window_days) do nothing`,
        [input.accountId, days, approach?.id ?? null, proposal?.id ?? null, new Date(input.at.getTime() + days * DAY), deps.clock.now()],
      );
    }
    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

interface DueCheck {
  id: string;
  account_id: string;
  window_days: number;
  approach_id: string | null;
  proposal_id: string | null;
  due_at: Date;
  first_outbound_at: Date;
  arm: string;
  synthetic: boolean;
}

/**
 * Measures every check that is due and not yet done, once. Each result is written back into
 * memory as evidence for or against the approach, tied to the trace of the action that preceded it.
 */
export async function runDueOutcomeChecks(
  deps: { db: pg.Pool; observer: OutcomeObserver; clock: Clock; environment: Environment },
): Promise<{ measured: number }> {
  return tracer().startActiveSpan('measure_outcomes', async (span) => {
    let measured = 0;
    try {
      for (;;) {
        const client = await deps.db.connect();
        try {
          await client.query('begin');
          // SKIP LOCKED: two workers never measure the same check.
          const check = (
            await client.query<DueCheck>(
              `select o.id, o.account_id, o.window_days, o.approach_id, o.proposal_id, o.due_at, a.first_outbound_at, a.arm, a.synthetic
               from outcome_check o join account a on a.id = o.account_id
               where o.checked_at is null and o.due_at <= $1
               order by o.due_at, o.id limit 1 for update of o skip locked`,
              [deps.clock.now()],
            )
          ).rows[0];
          if (!check) {
            await client.query('rollback');
            break;
          }

          const seen = await deps.observer.observe({ accountId: check.account_id, since: check.first_outbound_at, until: check.due_at, windowDays: check.window_days });
          if (seen.simulated && deps.environment !== 'demo') {
            throw new EnvironmentMismatchError('A simulated outcome was about to be recorded outside the demo environment.');
          }
          const now = deps.clock.now();
          const evidenceFactId = check.approach_id ? await writeEvidence(client, check, seen, now) : null;
          await client.query(
            `update outcome_check set checked_at = $2, replied = $3, meeting_booked = $4, deal_advanced = $5, opened = $6, simulated = $7, evidence_fact_id = $8
             where id = $1`,
            [check.id, now, seen.replied, seen.meetingBooked, seen.dealAdvanced, seen.opened ?? null, seen.simulated, evidenceFactId],
          );
          await audit(client, {
            at: now, actor: 'system', event: 'outcome_measured', entityType: 'account', entityId: check.account_id,
            detail: { windowDays: check.window_days, arm: check.arm, simulated: seen.simulated },
          });
          await client.query('commit');
          measured += 1;
        } catch (error) {
          await client.query('rollback').catch(() => {});
          throw error;
        } finally {
          client.release();
        }
      }
      span.setAttribute('gtm.outcomes.measured', measured);
      return { measured };
    } finally {
      span.end();
    }
  });
}

async function writeEvidence(
  client: pg.PoolClient,
  check: DueCheck,
  seen: { replied: boolean; meetingBooked: boolean; dealAdvanced: boolean; simulated: boolean },
  now: Date,
): Promise<string> {
  const approach = (await client.query<{ segment: string; angle: string; channel: string }>('select segment, angle, channel from approach where id = $1', [check.approach_id])).rows[0]!;
  const traceId = check.proposal_id
    ? ((await client.query<{ trace_id: string | null }>(
        `select trace_id from action_execution where proposal_id = $1 and verified_at is not null order by attempt desc limit 1`,
        [check.proposal_id],
      )).rows[0]?.trace_id ?? null)
    : null;

  const happened = [seen.replied && 'a reply', seen.meetingBooked && 'a meeting', seen.dealAdvanced && 'the deal moved forward'].filter(Boolean);
  const text =
    `${happened.length ? happened.join(', ') : 'No reply, no meeting, no deal progress'} within ${check.window_days} days ` +
    `(${approach.segment}, ${approach.angle}, by ${approach.channel}; ${check.arm} arm)${seen.simulated ? ' [simulated]' : ''}`;
  const value = {
    approachId: check.approach_id, windowDays: check.window_days, arm: check.arm,
    replied: seen.replied, meetingBooked: seen.meetingBooked, dealAdvanced: seen.dealAdvanced,
    simulated: seen.simulated, text,
  };

  const source = await client.query<{ id: string }>(
    `insert into source (kind, account_id, external_id, content_hash, occurred_at, synthetic)
     values ('outcome_observation', $1, $2, $3, $4, $5) returning id`,
    [check.account_id, check.id, `outcome:${check.id}`, check.due_at, check.synthetic],
  );
  const fact = await client.query<{ id: string }>(
    `insert into fact (account_id, type, attribute, value, value_text, authority, confidence, source_id, valid_from, recorded_at, trace_id)
     values ($1, 'approach_outcome', $2, $3, $4, 'measured_outcome', 1, $5, $6, $7, $8) returning id`,
    [check.account_id, `${check.approach_id}:${check.window_days}d`, JSON.stringify(value), text, source.rows[0]!.id, check.due_at, now, traceId],
  );
  await client.query(
    `insert into memory_decision (account_id, source_id, candidate, operation, result_fact_id, decided_by, reason, trace_id, created_at)
     values ($1, $2, $3, 'add', $4, 'rule', 'Measured outcome, written back as evidence for or against the approach.', $5, $6)`,
    [check.account_id, source.rows[0]!.id, JSON.stringify(value), fact.rows[0]!.id, traceId, now],
  );
  return fact.rows[0]!.id;
}
