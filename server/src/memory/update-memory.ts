import { trace } from '@opentelemetry/api';
import type pg from 'pg';
import { z } from 'zod';
import type { Candidate } from '../extraction/candidate.ts';
import type { Clock } from '../ports/clock.ts';
import type { StructuredModel } from '../ports/model.ts';
import { tracer } from '../telemetry.ts';
import { outranks, type Authority } from './authority.ts';
import type { FactRow } from './facts.ts';

export const UPDATE_PROMPT_VERSION = 'update-memory/1';

export type Operation = 'add' | 'complete' | 'invalidate' | 'ignore';

export interface MemoryDecision {
  operation: Operation;
  decidedBy: 'rule' | 'model';
  reason: string;
  conflict: boolean;
  comparedFactIds: string[];
  resultFactId: string | null;
}

export interface UpdateMemoryDeps {
  db: pg.Pool;
  model: StructuredModel;
  clock: Clock;
}

export interface UpdateMemoryInput {
  accountId: string;
  sourceId: string;
  /** Date of the source, YYYY-MM-DD. New facts are valid from that day. */
  sourceDate: string;
  authority: Authority;
  candidates: Candidate[];
  model?: string;
  promptVersion?: string;
}

/** Attributes an account has one value of at a time. A different value replaces the previous one. */
const singleValued = new Set(['budget', 'status', 'sector', 'company_size', 'has_website', 'location']);

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * What makes two facts of the same type and attribute "the same fact". A structured key
 * (amount, stage) lets a rule decide; free text can only be compared exactly, and anything
 * else needs judgement.
 */
function comparableKey(type: string, value: unknown, valueText: string): { key: string; structured: boolean } {
  const v = value as Record<string, unknown>;
  if (type === 'budget') return { key: `${v.amount} ${v.currency}`, structured: true };
  if (type === 'status') return { key: String(v.stage), structured: true };
  // A yes/no fact from structured data, e.g. "has a website" from a lead record.
  if (typeof v.present === 'boolean') return { key: `present:${v.present}`, structured: true };
  if (type === 'decision_maker') return { key: fold(String(v.name ?? valueText)), structured: false };
  return { key: fold(valueText), structured: false };
}

const modelDecision = z.object({
  operation: z.enum(['complete', 'invalidate', 'ignore']),
  targets: z.array(z.number().int()).describe('Numbers of the existing facts this decision is about'),
  reason: z.string(),
});

const system = `You maintain a memory of facts about a business we are selling to.
A new fact has been extracted. Compare it with the existing facts of the same kind and choose one operation:

- ignore: the new fact says the same thing as an existing fact, in other words. Give that fact's number in "targets".
- invalidate: the new fact replaces one or more existing facts, because the situation changed or they can no longer both be true. Give their numbers in "targets".
- complete: the new fact is true alongside the existing ones and adds something. "targets" is empty.

Give a one-sentence reason. Decide only from the facts shown.`;

/**
 * The explicit update step. Every candidate is compared with the current facts of the same
 * type and attribute, and ends as exactly one recorded decision: add, complete, invalidate
 * or ignore, with its reason. Rules decide what rules can; the model is asked only for
 * judgement; authority is checked last and always wins.
 */
export async function updateMemory(deps: UpdateMemoryDeps, input: UpdateMemoryInput): Promise<MemoryDecision[]> {
  return tracer().startActiveSpan('update_memory', async (span) => {
    try {
      const decisions: MemoryDecision[] = [];
      for (const candidate of input.candidates) decisions.push(await decideOne(deps, input, candidate));
      span.setAttributes({
        'gtm.account.id': input.accountId,
        'gtm.source.id': input.sourceId,
        'gtm.memory.prompt_version': UPDATE_PROMPT_VERSION,
        'gtm.memory.decisions': decisions.length,
        'gtm.memory.conflicts': decisions.filter((d) => d.conflict).length,
      });
      return decisions;
    } finally {
      span.end();
    }
  });
}

type Plan = Omit<MemoryDecision, 'resultFactId'> & {
  /** Current facts whose validity ends when the candidate's begins. */
  invalidate: FactRow[];
  /** When set, the candidate is recorded as history that ended at this date. */
  endsAt?: Date;
};

async function decideOne(deps: UpdateMemoryDeps, input: UpdateMemoryInput, candidate: Candidate): Promise<MemoryDecision> {
  const validFrom = new Date(`${input.sourceDate}T12:00:00Z`);
  const client = await deps.db.connect();
  try {
    await client.query('begin');
    // One writer per account: two sources arriving together must not both "add the first fact".
    await client.query('select pg_advisory_xact_lock(727003, hashtext($1))', [input.accountId]);

    const near = (
      await client.query<FactRow>(
        `select * from fact
         where account_id = $1 and type = $2 and attribute = $3 and superseded_at is null and valid_to is null
         order by valid_from, recorded_at, id`,
        [input.accountId, candidate.type, candidate.attribute],
      )
    ).rows;

    const plan = await planFor(deps, input, candidate, near, validFrom);
    const now = deps.clock.now();
    const traceId = trace.getActiveSpan()?.spanContext().traceId ?? null;

    let resultFactId: string | null = null;
    if (plan.operation !== 'ignore') {
      for (const old of plan.invalidate) await closeValidity(client, old, validFrom, now);
      resultFactId = await insertFact(client, input, candidate, validFrom, plan.endsAt ?? null, now, traceId);
    }

    await client.query(
      `insert into memory_decision (account_id, source_id, candidate, operation, compared_fact_ids, result_fact_id, decided_by, reason, conflict, trace_id, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [input.accountId, input.sourceId, JSON.stringify(candidate), plan.operation, plan.comparedFactIds, resultFactId, plan.decidedBy, plan.reason, plan.conflict, traceId, now],
    );
    await client.query('commit');
    return { operation: plan.operation, decidedBy: plan.decidedBy, reason: plan.reason, conflict: plan.conflict, comparedFactIds: plan.comparedFactIds, resultFactId };
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

async function planFor(deps: UpdateMemoryDeps, input: UpdateMemoryInput, candidate: Candidate, near: FactRow[], validFrom: Date): Promise<Plan> {
  const comparedFactIds = near.map((f) => f.id);
  const rule = (operation: Operation, reason: string, extra: Partial<Plan> = {}): Plan => ({
    operation, decidedBy: 'rule', reason, conflict: false, comparedFactIds, invalidate: [], ...extra,
  });

  if (near.length === 0) return rule('add', 'No current fact of this type and attribute.');

  const mine = comparableKey(candidate.type, candidate.value, candidate.valueText);
  const duplicate = near.find((f) => comparableKey(f.type, f.value, f.value_text).key === mine.key);
  if (duplicate) return rule('ignore', `Same as fact ${duplicate.id}.`, { comparedFactIds: [duplicate.id] });

  // A structured value that differs is a change by definition: no judgement needed.
  if (mine.structured) return withAuthority(input, validFrom, rule('invalidate', 'A different value for a single-valued fact.', { invalidate: near }));

  const answer = (
    await deps.model.generate({
      functionId: 'update-memory',
      system,
      prompt: renderPrompt(candidate, near),
      schema: modelDecision,
    })
  ).object;
  const flagged = (reason: string): Plan => ({ operation: 'ignore', decidedBy: 'model', reason, conflict: true, comparedFactIds, invalidate: [] });

  const targets = answer.targets.map((n) => near[n]);
  if (targets.some((t) => t === undefined)) {
    return flagged(`The model pointed at a fact that does not exist (${answer.targets.join(', ')}). Nothing was changed. Its reason: ${answer.reason}`);
  }
  if (answer.operation === 'invalidate' && targets.length === 0) {
    return flagged(`The model chose to invalidate without saying which fact. Nothing was changed. Its reason: ${answer.reason}`);
  }
  if (answer.operation === 'complete' && singleValued.has(candidate.attribute)) {
    return flagged(`The model wanted two values for "${candidate.attribute}", which holds one. Nothing was changed. Its reason: ${answer.reason}`);
  }

  const plan: Plan = {
    operation: answer.operation,
    decidedBy: 'model',
    reason: answer.reason,
    conflict: false,
    comparedFactIds,
    invalidate: answer.operation === 'invalidate' ? (targets as FactRow[]) : [],
  };
  return answer.operation === 'invalidate' ? withAuthority(input, validFrom, plan) : plan;
}

/** Authority and time are checked last, whoever decided: a rule or the model. */
function withAuthority(input: UpdateMemoryInput, validFrom: Date, plan: Plan): Plan {
  const stronger = plan.invalidate.find((f) => f.authority !== 'measured_outcome' && outranks(f.authority, input.authority));
  if (stronger) {
    return {
      ...plan,
      operation: 'ignore',
      conflict: true,
      invalidate: [],
      reason: `Contradicts fact ${stronger.id}, which comes from a higher authority (${stronger.authority} over ${input.authority}). Nothing was changed. ${plan.reason}`,
    };
  }
  // A source older than what is current does not replace it: it becomes history.
  const earliest = plan.invalidate.reduce<Date | null>((min, f) => (min && min <= f.valid_from ? min : f.valid_from), null);
  if (earliest && validFrom < earliest) {
    return { ...plan, operation: 'add', invalidate: [], endsAt: earliest, reason: `Older than the current fact: recorded as history that ended on ${earliest.toISOString().slice(0, 10)}.` };
  }
  return plan;
}

function renderPrompt(candidate: Candidate, near: FactRow[]): string {
  const existing = near.map((f, i) => `[${i}] ${f.value_text} (since ${f.valid_from.toISOString().slice(0, 10)}, from ${f.authority})`);
  return `Kind of fact: ${candidate.type} / ${candidate.attribute}\n\nExisting facts:\n${existing.join('\n')}\n\nNew fact:\n${candidate.valueText}\nQuote: "${candidate.quote}"`;
}

/** The world changed: the old record is superseded by a copy whose validity ends. */
async function closeValidity(client: pg.PoolClient, old: FactRow, endsAt: Date, now: Date): Promise<void> {
  const validTo = endsAt < old.valid_from ? old.valid_from : endsAt;
  const copy = await client.query<{ id: string }>(
    `insert into fact (account_id, type, attribute, value, value_text, authority, confidence, source_id, segment_id,
                       quote, quote_start, quote_end, speaker_role, speaker_label, valid_from, valid_to, recorded_at,
                       trace_id, model, prompt_version)
     select account_id, type, attribute, value, value_text, authority, confidence, source_id, segment_id,
            quote, quote_start, quote_end, speaker_role, speaker_label, valid_from, $2, $3,
            trace_id, model, prompt_version
     from fact where id = $1 returning id`,
    [old.id, validTo, now],
  );
  await client.query('update fact set superseded_at = $2, superseded_by = $3 where id = $1', [old.id, now, copy.rows[0]!.id]);
}

async function insertFact(
  client: pg.PoolClient,
  input: UpdateMemoryInput,
  candidate: Candidate,
  validFrom: Date,
  validTo: Date | null,
  now: Date,
  traceId: string | null,
): Promise<string> {
  const segment = await client.query<{ id: string }>(
    'select id from source_segment where source_id = $1 and ordinal = $2',
    [input.sourceId, candidate.segmentOrdinal],
  );
  const { rows } = await client.query<{ id: string }>(
    `insert into fact (account_id, type, attribute, value, value_text, authority, confidence, source_id, segment_id,
                       quote, quote_start, quote_end, speaker_role, speaker_label, valid_from, valid_to, recorded_at,
                       trace_id, model, prompt_version)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
     returning id`,
    [
      input.accountId, candidate.type, candidate.attribute, JSON.stringify(candidate.value), candidate.valueText,
      input.authority, input.authority === 'model_extraction' ? candidate.confidence : 1, input.sourceId,
      segment.rows[0]?.id ?? null, candidate.quote || null, candidate.quoteStart, candidate.quoteEnd,
      candidate.speakerRole, candidate.speakerLabel, validFrom, validTo, now, traceId,
      input.model ?? null, input.promptVersion ?? null,
    ],
  );
  return rows[0]!.id;
}
