import { createHash } from 'node:crypto';
import { trace } from '@opentelemetry/api';
import type pg from 'pg';
import { audit } from '../execution/audit.ts';
import { currentFacts, type FactRow } from '../memory/facts.ts';
import type { Clock } from '../ports/clock.ts';
import type { Crm } from '../ports/crm.ts';
import { tracer } from '../telemetry.ts';
import { matchApproach } from './approach.ts';

export type ActionType = 'create_company' | 'create_deal';
export type NotProposedReason = 'holdout' | 'no_facts' | 'not_interested' | 'no_matching_approach';

export interface ProposalSummary {
  id: string;
  actionType: ActionType;
  status: string;
}

export interface NewProposal {
  accountId: string;
  origin: 'qualify_lead';
  actionType: ActionType;
  approachId: string | null;
  payload: Record<string, unknown>;
  preview: { before: unknown; after: unknown };
  citations: { factId: string; role: 'supports' | 'evidence_for' | 'evidence_against' }[];
}

/**
 * Stores a proposal with the facts it cites. One company and one deal per account: asking
 * again returns the existing proposal. A proposal without a cited fact is refused.
 */
export async function createProposal(deps: { db: pg.Pool; clock: Clock }, proposal: NewProposal): Promise<ProposalSummary> {
  if (proposal.citations.length === 0) {
    throw new Error('A proposal must cite at least one fact: there is nothing for a human to check otherwise.');
  }
  const key = createHash('sha256').update(`${proposal.accountId}:${proposal.actionType}`).digest('hex');
  const client = await deps.db.connect();
  try {
    await client.query('begin');
    const now = deps.clock.now();
    const inserted = await client.query<{ id: string; status: string }>(
      `insert into proposal (account_id, origin, action_type, approach_id, payload, preview, idempotency_key, trace_id, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (idempotency_key) do nothing returning id, status`,
      [
        proposal.accountId, proposal.origin, proposal.actionType, proposal.approachId, JSON.stringify(proposal.payload),
        JSON.stringify(proposal.preview), key, trace.getActiveSpan()?.spanContext().traceId ?? null, now,
      ],
    );
    let row = inserted.rows[0];
    if (row) {
      for (const c of proposal.citations) {
        await client.query('insert into proposal_citation (proposal_id, fact_id, role) values ($1, $2, $3)', [row.id, c.factId, c.role]);
      }
      await audit(client, {
        at: now, actor: 'system', event: 'proposal_created', entityType: 'proposal', entityId: row.id,
        detail: { actionType: proposal.actionType, origin: proposal.origin, citedFacts: proposal.citations.length },
      });
    } else {
      row = (await client.query<{ id: string; status: string }>('select id, status from proposal where idempotency_key = $1', [key])).rows[0]!;
    }
    await client.query('commit');
    return { id: row.id, actionType: proposal.actionType, status: row.status };
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * What was measured on other accounts treated with this approach: the five most recent
 * outcomes, each cited as evidence for or against it.
 */
async function evidenceFor(db: pg.Pool, approachId: string, accountId: string): Promise<NewProposal['citations']> {
  const { rows } = await db.query<{ id: string; worked: boolean }>(
    `select id, ((value->>'replied')::boolean or (value->>'meetingBooked')::boolean or (value->>'dealAdvanced')::boolean) as worked
     from fact
     where type = 'approach_outcome' and superseded_at is null and account_id <> $2
       and value->>'approachId' = $1 and value->>'arm' = 'treatment'
     order by valid_from desc, id limit 5`,
    [approachId, accountId],
  );
  return rows.map((r) => ({ factId: r.id, role: r.worked ? ('evidence_for' as const) : ('evidence_against' as const) }));
}

/**
 * Fixed workflow: the same memory always gives the same proposals.
 *
 * 1. Holdout, no facts, or a prospect who said no: nothing is proposed, and the reason is logged.
 * 2. The account must fall in the segment of an active approach.
 * 3. Propose the company if the CRM does not have it.
 * 4. Propose a deal once a conversation happened (a status, a budget or a next step), if there is none.
 *    The deal cites what was measured on other accounts treated with the same approach.
 */
export async function qualifyLead(
  deps: { db: pg.Pool; crm: Crm; clock: Clock },
  input: { accountId: string },
): Promise<{ proposals: ProposalSummary[]; notProposed?: NotProposedReason }> {
  return tracer().startActiveSpan('qualify_lead', async (span) => {
    try {
      span.setAttribute('gtm.account.id', input.accountId);
      const account = (
        await deps.db.query<{ display_name: string; arm: string }>('select display_name, arm from account where id = $1', [input.accountId])
      ).rows[0];
      if (!account) throw new Error(`No account ${input.accountId}.`);

      const notProposed = async (reason: NotProposedReason) => {
        await audit(deps.db, { at: deps.clock.now(), actor: 'system', event: 'proposal_not_made', entityType: 'account', entityId: input.accountId, detail: { reason } });
        span.setAttribute('gtm.qualify.not_proposed', reason);
        return { proposals: [], notProposed: reason };
      };

      if (account.arm === 'holdout') return notProposed('holdout');
      const facts = await currentFacts(deps.db, input.accountId);
      if (facts.length === 0) return notProposed('no_facts');

      const one = (type: string, attribute = type) => facts.find((f) => f.type === type && f.attribute === attribute);
      const valueOf = (f: FactRow | undefined) => (f?.value ?? {}) as Record<string, unknown>;
      const status = one('status');
      if (valueOf(status).stage === 'not_interested') return notProposed('not_interested');

      const sector = one('icp_attribute', 'sector');
      const website = one('icp_attribute', 'has_website');
      const approach = await matchApproach(deps.db, facts);
      if (!approach) return notProposed('no_matching_approach');

      const cite = (...cited: (FactRow | undefined)[]) =>
        cited.filter((f) => f !== undefined).map((f) => ({ factId: f.id, role: 'supports' as const }));
      const location = one('icp_attribute', 'location');
      const proposals: ProposalSummary[] = [];

      const company = await deps.crm.findCompany(input.accountId);
      if (!company) {
        const keys = (await deps.db.query<{ kind: string; value: string }>('select kind, value from account_key where account_id = $1', [input.accountId])).rows;
        const after = {
          name: account.display_name,
          domain: keys.find((k) => k.kind === 'domain')?.value ?? null,
          phone: keys.find((k) => k.kind === 'phone')?.value ?? null,
          city: location?.value_text ?? null,
        };
        proposals.push(
          await createProposal(deps, {
            accountId: input.accountId, origin: 'qualify_lead', actionType: 'create_company', approachId: null,
            payload: after, preview: { before: null, after }, citations: cite(sector, website, location),
          }),
        );
      }

      const budget = one('budget');
      const nextStep = one('next_step');
      const conversation = [status, budget, nextStep].filter((f) => f !== undefined);
      if (conversation.length > 0 && !(await deps.crm.findDeal(input.accountId))) {
        const after = { name: account.display_name, amount: (valueOf(budget).amount as number | undefined) ?? null, stage: 'first stage of the pipeline' };
        proposals.push(
          await createProposal(deps, {
            accountId: input.accountId, origin: 'qualify_lead', actionType: 'create_deal', approachId: approach.id,
            payload: { name: after.name, amount: after.amount }, preview: { before: null, after },
            citations: [...cite(sector, website, ...conversation), ...(await evidenceFor(deps.db, approach.id, input.accountId))],
          }),
        );
      }

      span.setAttribute('gtm.qualify.proposals', proposals.length);
      return { proposals };
    } finally {
      span.end();
    }
  });
}
