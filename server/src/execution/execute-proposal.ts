import { createDoneGate } from '@mferret/done-gate';
import { isSpanContextValid } from '@opentelemetry/api';
import type pg from 'pg';
import { assertNotSyntheticInReal, type Environment } from '../environment.ts';
import type { Clock } from '../ports/clock.ts';
import type { CompanyFields, Crm, DealFields } from '../ports/crm.ts';
import { tracer } from '../telemetry.ts';
import { audit } from './audit.ts';

export class ProposalStateError extends Error {
  override name = 'ProposalStateError';
}

/** The proposal was sent back to the operator instead of being retried. */
export class ProposalChangedError extends ProposalStateError {
  override name = 'ProposalChangedError';
}

export interface ExecutionDeps {
  db: pg.Pool;
  crm: Crm;
  clock: Clock;
  environment: Environment;
}

/** Refuses, before anything is decided or written, a synthetic account in the real environment. */
async function refuseSyntheticInReal(db: Pick<pg.Pool, 'query'>, environment: Environment, proposalId: string): Promise<void> {
  if (environment !== 'real') return;
  const account = (
    await db.query<{ synthetic: boolean; name: string }>(
      'select a.synthetic, a.display_name as name from proposal p join account a on a.id = p.account_id where p.id = $1',
      [proposalId],
    )
  ).rows[0];
  if (account) assertNotSyntheticInReal(environment, account);
}

export interface ExecutionResult {
  status: 'verified' | 'failed';
  crmObjectId: string | null;
  traceId: string | null;
  reason?: string;
}

interface ProposalRow {
  id: string;
  account_id: string;
  action_type: 'create_company' | 'create_deal';
  status: string;
  payload: Record<string, unknown>;
  edited_payload: Record<string, unknown> | null;
}

/**
 * The operator's decision on a pending proposal. Approving may carry edited values; the
 * original proposal is kept next to them. Rejecting needs a reason: rejections are how the
 * system learns. A decision is final.
 */
export async function decideProposal(
  deps: { db: pg.Pool; clock: Clock; environment: Environment },
  input: { proposalId: string; decision: 'approve' | 'reject'; reason?: string; editedPayload?: Record<string, unknown> },
): Promise<void> {
  if (input.decision === 'reject' && !input.reason?.trim()) {
    throw new Error('Rejecting a proposal needs a reason: say what was wrong with it.');
  }
  // An approval is a promise to write: it is not taken for an account that may never be written.
  if (input.decision === 'approve') await refuseSyntheticInReal(deps.db, deps.environment, input.proposalId);
  const now = deps.clock.now();
  const status = input.decision === 'approve' ? 'approved' : 'rejected';
  const updated = await deps.db.query(
    `update proposal set status = $2, decided_by = 'human', decided_at = $3, decision_reason = $4, edited_payload = $5
     where id = $1 and status = 'pending'`,
    [input.proposalId, status, now, input.reason?.trim() ?? null, input.editedPayload ? JSON.stringify(input.editedPayload) : null],
  );
  if (updated.rowCount === 0) {
    const current = (await deps.db.query<{ status: string }>('select status from proposal where id = $1', [input.proposalId])).rows[0];
    throw new ProposalStateError(
      current ? `This proposal is already ${current.status}. A decision cannot be changed.` : `No proposal ${input.proposalId}.`,
    );
  }
  await audit(deps.db, {
    at: now, actor: 'human', event: `proposal_${status}`, entityType: 'proposal', entityId: input.proposalId,
    detail: { edited: input.editedPayload !== undefined, ...(input.reason ? { reason: input.reason.trim() } : {}) },
  });
}

/** Fields that differ between what was approved and what the CRM holds. */
function differences(expected: Record<string, unknown>, observed: Record<string, unknown> | null): string[] {
  if (!observed) return ['the record does not exist'];
  return Object.keys(expected)
    .filter((key) => expected[key] !== observed[key])
    .map((key) => `${key}: expected ${JSON.stringify(expected[key])}, found ${JSON.stringify(observed[key])}`);
}

/**
 * Carries out an approved proposal: write to the CRM, read it back, and call it done only if
 * the CRM holds what was approved. Safe to call again: a verified proposal returns its result
 * without touching the CRM, and a failed one is retried against idempotent writes.
 */
export async function executeProposal(deps: ExecutionDeps, input: { proposalId: string }): Promise<ExecutionResult> {
  return tracer().startActiveSpan('execute_proposal', async (span): Promise<ExecutionResult> => {
    const traceId = isSpanContextValid(span.spanContext()) ? span.spanContext().traceId : null;
    try {
      span.setAttribute('gtm.proposal.id', input.proposalId);
      // Checked again here: this is the last step before the CRM, whatever led to it.
      await refuseSyntheticInReal(deps.db, deps.environment, input.proposalId);

      // Claim the proposal. Only one execution can hold it.
      const claim = await deps.db.connect();
      let proposal: ProposalRow;
      let attempt: number;
      try {
        await claim.query('begin');
        const found = (await claim.query<ProposalRow>('select * from proposal where id = $1 for update', [input.proposalId])).rows[0];
        if (!found) throw new ProposalStateError(`No proposal ${input.proposalId}.`);
        if (found.status === 'verified') {
          await claim.query('rollback');
          const last = (
            await claim.query<{ crm_object_id: string | null; trace_id: string | null }>(
              'select crm_object_id, trace_id from action_execution where proposal_id = $1 order by attempt desc limit 1',
              [found.id],
            )
          ).rows[0];
          return { status: 'verified', crmObjectId: last?.crm_object_id ?? null, traceId: last?.trace_id ?? null };
        }
        if (found.status !== 'approved' && found.status !== 'failed') {
          throw new ProposalStateError(
            `This proposal is ${found.status}. Only a proposal approved by the operator can be executed.`,
          );
        }
        if (found.status === 'failed') {
          // A retry writes what was approved. If a cited fact has stopped being true since, the approval
          // no longer covers what memory says: the proposal goes back to the operator instead.
          const moved = (
            await claim.query<{ value_text: string }>(
              `select f.value_text from proposal_citation c join fact f on f.id = c.fact_id
               where c.proposal_id = $1 and f.superseded_at is not null order by f.valid_from, f.id`,
              [found.id],
            )
          ).rows;
          if (moved.length > 0) {
            const now = deps.clock.now();
            await claim.query(
              `update proposal set status = 'pending', decided_by = null, decided_at = null, decision_reason = null, edited_payload = null where id = $1`,
              [found.id],
            );
            await audit(claim, {
              at: now, actor: 'system', event: 'proposal_returned_to_pending', entityType: 'proposal', entityId: found.id,
              detail: { reason: 'memory_changed_since_approval', facts: moved.map((f) => f.value_text) },
            });
            await claim.query('commit');
            throw new ProposalChangedError(
              `Memory changed since this proposal was approved: ${moved.map((f) => `"${f.value_text}"`).join(', ')} no longer holds. ` +
                'Nothing was written. The proposal is waiting for your approval again.',
            );
          }
        }
        attempt = Number((await claim.query('select count(*) from action_execution where proposal_id = $1', [found.id])).rows[0].count) + 1;
        await claim.query(`update proposal set status = 'executing' where id = $1`, [found.id]);
        await claim.query('commit');
        proposal = found;
      } catch (error) {
        // Sending a proposal back to the operator is committed before it is reported.
        if (!(error instanceof ProposalChangedError)) await claim.query('rollback').catch(() => {});
        throw error;
      } finally {
        claim.release();
      }

      const payload = proposal.edited_payload ?? proposal.payload;
      const objectType = proposal.action_type === 'create_company' ? 'company' : 'deal';
      let expected: Record<string, unknown>;
      let observed: Record<string, unknown> | null = null;
      let crmObjectId: string | null = null;

      const finish = async (
        writeStatus: 'written' | 'error',
        outcome: 'done' | 'not_done',
        reason: string | undefined,
      ): Promise<ExecutionResult> => {
        const now = deps.clock.now();
        const status: ExecutionResult['status'] = outcome === 'done' ? 'verified' : 'failed';
        await deps.db.query(
          `insert into action_execution (proposal_id, attempt, crm_object_type, crm_object_id, write_status, verification, verified_at, trace_id, created_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [proposal.id, attempt, objectType, crmObjectId, writeStatus, JSON.stringify({ outcome, expected, observed, ...(reason ? { reason } : {}) }), outcome === 'done' ? now : null, traceId, now],
        );
        await deps.db.query('update proposal set status = $2 where id = $1', [proposal.id, status]);
        await audit(deps.db, {
          at: now, actor: 'system', event: `proposal_${status}`, entityType: 'proposal', entityId: proposal.id,
          detail: { attempt, objectType, crmObjectId, ...(reason ? { reason } : {}) },
        });
        span.setAttribute('gtm.execution.outcome', outcome);
        return { status, crmObjectId, traceId, ...(reason ? { reason } : {}) };
      };

      let readBack: () => Promise<Record<string, unknown> | null>;
      try {
        if (proposal.action_type === 'create_company') {
          const fields = payload as unknown as CompanyFields;
          expected = { name: fields.name, domain: fields.domain, phone: fields.phone, city: fields.city };
          crmObjectId = (await deps.crm.createCompany(proposal.account_id, fields)).id;
          readBack = async () => (await deps.crm.findCompany(proposal.account_id)) as Record<string, unknown> | null;
        } else {
          const fields = payload as unknown as DealFields;
          expected = { name: fields.name, amount: fields.amount };
          crmObjectId = (await deps.crm.createDeal(proposal.account_id, fields)).id;
          const noteBody = await renderNote(deps.db, proposal.id, traceId);
          await deps.crm.addDealNote(proposal.account_id, { key: proposal.id, body: noteBody });
          readBack = async () => {
            const deal = await deps.crm.findDeal(proposal.account_id);
            const note = await deps.crm.findDealNote(proposal.account_id, proposal.id);
            // A CRM may reformat a note body. What must survive is the line that carries the trace.
            return deal ? { ...deal, noteCarriesTrace: traceId ? (note?.body.includes(`gtm-trace: ${traceId}`) ?? false) : note !== null } : null;
          };
          expected.noteCarriesTrace = true;
        }
      } catch (error) {
        expected ??= {};
        const reason = error instanceof Error ? error.message : String(error);
        await audit(deps.db, { at: deps.clock.now(), actor: 'system', event: 'crm_write_error', entityType: 'proposal', entityId: proposal.id, detail: { attempt, reason } });
        return finish('error', 'not_done', reason);
      }
      await audit(deps.db, { at: deps.clock.now(), actor: 'system', event: 'crm_write', entityType: 'proposal', entityId: proposal.id, detail: { attempt, objectType, crmObjectId } });

      // "Written" is a claim. The gate asks the CRM whether it is true.
      const gate = createDoneGate({
        name: 'crm-write',
        maxRefusals: 1,
        check: async () => {
          observed = await readBack();
          const diff = differences(expected, observed);
          return diff.length === 0 ? { ok: true } : { ok: false, reason: `The CRM does not hold what was approved (${diff.join('; ')}).` };
        },
      });
      const decision = await gate.decide(`${objectType} written for proposal ${proposal.id}`);
      return decision.accepted ? finish('written', 'done', undefined) : finish('written', 'not_done', decision.reason);
    } finally {
      span.end();
    }
  });
}

/** The note left on the deal: why it was created, and the trace that links it to this run. */
async function renderNote(db: pg.Pool, proposalId: string, traceId: string | null): Promise<string> {
  const { rows } = await db.query<{ value_text: string; authority: string; valid_from: Date }>(
    `select f.value_text, f.authority, f.valid_from from proposal_citation c join fact f on f.id = c.fact_id
     where c.proposal_id = $1 order by f.valid_from, f.id`,
    [proposalId],
  );
  const facts = rows.map((f) => `- ${f.value_text} (${f.authority.replaceAll('_', ' ')}, ${f.valid_from.toISOString().slice(0, 10)})`);
  return ['Created by gtm-memory after approval. Based on:', ...facts, ...(traceId ? [`gtm-trace: ${traceId}`] : [])].join('\n');
}
