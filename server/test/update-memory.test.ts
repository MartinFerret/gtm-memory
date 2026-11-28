import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { Candidate } from '../src/extraction/candidate.ts';
import type { Authority } from '../src/memory/authority.ts';
import { correctFact, currentFacts, factsAsKnownAt, factHistory } from '../src/memory/facts.ts';
import { updateMemory } from '../src/memory/update-memory.ts';
import { fixedClock } from '../src/ports/clock.ts';
import { scriptedModel } from '../src/ports/model.ts';
import { createTestDb, type TestDb } from './helpers/test-db.ts';

let db: TestDb;
let accountId: string;
let clock: ReturnType<typeof fixedClock>;

beforeAll(async () => {
  db = await createTestDb();
});
afterAll(() => db.dispose());
beforeEach(async () => {
  await db.pool.query('truncate account, source cascade');
  clock = fixedClock('2026-11-03T18:00:00Z');
  accountId = (
    await db.pool.query(`insert into account (display_name, arm, synthetic) values ('Boulangerie synthétique', 'treatment', true) returning id`)
  ).rows[0].id;
});

/** A source with one segment holding `text`, so quotes can be proven. */
async function source(date: string, text: string) {
  const s = await db.pool.query(
    `insert into source (kind, account_id, content_hash, occurred_at, synthetic) values ('call_transcript', $1, gen_random_uuid()::text, $2, true) returning id`,
    [accountId, `${date}T12:00:00Z`],
  );
  await db.pool.query(
    `insert into source_segment (source_id, ordinal, speaker_role, speaker_label, text, start_char, end_char) values ($1, 0, 'prospect', 'Mme Durand', $2, 0, $3)`,
    [s.rows[0].id, text, text.length],
  );
  return { sourceId: s.rows[0].id as string, sourceDate: date };
}

const candidate = (overrides: Partial<Candidate> & Pick<Candidate, 'type' | 'value' | 'quote'>): Candidate => ({
  attribute: overrides.type,
  valueText: overrides.quote,
  segmentOrdinal: 0,
  quoteStart: 0,
  quoteEnd: overrides.quote.length,
  speakerRole: 'prospect',
  speakerLabel: 'Mme Durand',
  confidence: 0.9,
  ...overrides,
});
const budget = (amount: number) =>
  candidate({ type: 'budget', quote: `${amount} euros`, value: { amount, currency: 'EUR', text: `Budget de ${amount} euros` } });
const objection = (text: string) => candidate({ type: 'objection', quote: text, value: { text } });

/** Fails the test if the update step asks a model: used where a rule must decide alone. */
const noModel = scriptedModel(() => {
  throw new Error('the model must not be asked here');
});

async function remember(
  date: string,
  candidates: Candidate[],
  options: { authority?: Authority; model?: ReturnType<typeof scriptedModel> } = {},
) {
  const text = candidates.map((c) => c.quote).join(' ');
  const src = await source(date, text);
  // Quotes sit one after the other in the segment.
  let offset = 0;
  const placed = candidates.map((c) => {
    const start = text.indexOf(c.quote, offset);
    offset = start + c.quote.length;
    return { ...c, quoteStart: start, quoteEnd: offset };
  });
  return updateMemory(
    { db: db.pool, model: options.model ?? noModel, clock },
    { accountId, ...src, authority: options.authority ?? 'model_extraction', candidates: placed },
  );
}

const amounts = (facts: { value: unknown }[]) => facts.map((f) => (f.value as { amount: number }).amount);
const decisions = async () =>
  (await db.pool.query('select operation, decided_by, reason, conflict, compared_fact_ids, result_fact_id from memory_decision order by seq')).rows;

describe('rules decide what a rule can decide', () => {
  test('the first fact of its kind is added, with its proof', async () => {
    await remember('2026-11-03', [budget(1500)]);

    const [fact] = await currentFacts(db.pool, accountId);
    expect(fact).toMatchObject({ type: 'budget', authority: 'model_extraction', quote: '1500 euros', speaker_label: 'Mme Durand', valid_to: null });
    expect(fact!.valid_from.toISOString()).toBe('2026-11-03T12:00:00.000Z');
    expect(await decisions()).toMatchObject([{ operation: 'add', decided_by: 'rule', conflict: false, result_fact_id: fact!.id }]);
  });

  test('the same fact from another source changes nothing, and the decision says what it duplicates', async () => {
    await remember('2026-11-03', [budget(1500)]);
    const [original] = await currentFacts(db.pool, accountId);

    await remember('2026-11-05', [budget(1500)]);

    expect(await currentFacts(db.pool, accountId)).toHaveLength(1);
    expect((await decisions())[1]).toMatchObject({ operation: 'ignore', decided_by: 'rule', compared_fact_ids: [original!.id], result_fact_id: null });
  });
});

describe('a contradicted fact is invalidated, never overwritten', () => {
  test('a new budget closes the old one and keeps it readable', async () => {
    await remember('2026-11-03', [budget(1500)]);
    await remember('2026-11-17', [budget(2000)]);

    expect(amounts(await currentFacts(db.pool, accountId))).toEqual([2000]);
    const history = await factHistory(db.pool, accountId);
    expect(history.map((f) => [(f.value as { amount: number }).amount, f.valid_from.toISOString().slice(0, 10), f.valid_to?.toISOString().slice(0, 10) ?? null])).toEqual([
      [1500, '2026-11-03', '2026-11-17'],
      [2000, '2026-11-17', null],
    ]);
    expect((await decisions())[1]).toMatchObject({ operation: 'invalidate', decided_by: 'rule' });
  });

  test('the account as known on a past date still shows what we believed then', async () => {
    await remember('2026-11-03', [budget(1500)]);
    const before = clock.now();
    clock.advanceDays(14);
    await remember('2026-11-17', [budget(2000)]);

    expect(amounts(await factsAsKnownAt(db.pool, accountId, before))).toEqual([1500]);
    expect(amounts(await factsAsKnownAt(db.pool, accountId, clock.now()))).toEqual([2000]);
  });

  test('an older source that arrives late becomes history and does not replace what is current', async () => {
    await remember('2026-11-03', [budget(1500)]);
    await remember('2026-10-01', [budget(1000)]);

    expect(amounts(await currentFacts(db.pool, accountId))).toEqual([1500]);
    const history = await factHistory(db.pool, accountId);
    expect(history.map((f) => [(f.value as { amount: number }).amount, f.valid_to?.toISOString().slice(0, 10) ?? null])).toEqual([
      [1000, '2026-11-03'],
      [1500, null],
    ]);
  });

  test('no fact row is ever rewritten: only superseded_at can be set, once', async () => {
    await remember('2026-11-03', [budget(1500)]);
    const [fact] = await currentFacts(db.pool, accountId);

    await expect(db.pool.query(`update fact set value = '{"amount": 9}' where id = $1`, [fact!.id])).rejects.toThrow(/immutable/);
    await expect(db.pool.query(`update fact set valid_to = now() where id = $1`, [fact!.id])).rejects.toThrow(/immutable/);

    await db.pool.query(`update fact set superseded_at = now() where id = $1`, [fact!.id]);
    await expect(db.pool.query(`update fact set superseded_at = now() where id = $1`, [fact!.id])).rejects.toThrow(/already superseded/);
  });

  test('a model extraction without a quote cannot be stored', async () => {
    const src = await source('2026-11-03', 'x');
    await expect(
      db.pool.query(
        `insert into fact (account_id, type, attribute, value, value_text, authority, confidence, source_id, valid_from, recorded_at)
         values ($1, 'budget', 'budget', '{}', 'x', 'model_extraction', 1, $2, now(), now())`,
        [accountId, src.sourceId],
      ),
    ).rejects.toThrow(/check constraint/);
  });
});

describe('a lower authority never replaces a higher one', () => {
  test('a model extraction that contradicts a human-entered CRM value changes nothing and is recorded as a conflict', async () => {
    await remember('2026-11-03', [budget(3000)], { authority: 'crm_human_field' });
    await remember('2026-11-17', [budget(1500)]);

    const current = await currentFacts(db.pool, accountId);
    expect(current.map((f) => [(f.value as { amount: number }).amount, f.authority])).toEqual([[3000, 'crm_human_field']]);
    expect((await decisions())[1]).toMatchObject({ operation: 'ignore', decided_by: 'rule', conflict: true, compared_fact_ids: [current[0]!.id] });
  });

  test('a human note replaces a model extraction', async () => {
    await remember('2026-11-03', [budget(1500)]);
    await remember('2026-11-04', [budget(1800)], { authority: 'human_note' });
    expect((await currentFacts(db.pool, accountId)).map((f) => f.authority)).toEqual(['human_note']);
  });

  test('third-party data ranks above a model extraction and below a human note', async () => {
    await remember('2026-11-03', [budget(1000)], { authority: 'third_party_data' });
    await remember('2026-11-04', [budget(1500)]);
    await remember('2026-11-05', [budget(1800)], { authority: 'human_note' });
    expect(amounts(await currentFacts(db.pool, accountId))).toEqual([1800]);
    expect((await decisions()).map((d) => [d.operation, d.conflict])).toEqual([['add', false], ['ignore', true], ['invalidate', false]]);
  });
});

describe('the model decides only what needs judgement', () => {
  const deciding = (answer: { operation: string; targets: number[]; reason: string }) => scriptedModel(() => answer);

  test('a second, different objection is kept next to the first', async () => {
    await remember('2026-11-03', [objection('trop cher')]);
    const model = deciding({ operation: 'complete', targets: [], reason: 'A different objection.' });
    await remember('2026-11-05', [objection('pas le temps')], { model });

    expect((await currentFacts(db.pool, accountId)).map((f) => f.value_text).sort()).toEqual(['pas le temps', 'trop cher']);
    expect((await decisions())[1]).toMatchObject({ operation: 'complete', decided_by: 'model', reason: 'A different objection.' });
    expect(model.requests[0]!.prompt).toContain('[0] trop cher');
    expect(model.requests[0]!.prompt).toContain('pas le temps');
  });

  test('the same objection in other words is ignored', async () => {
    await remember('2026-11-03', [objection('trop cher')]);
    await remember('2026-11-05', [objection("c'est hors de prix")], { model: deciding({ operation: 'ignore', targets: [0], reason: 'Same objection, reworded.' }) });
    expect(await currentFacts(db.pool, accountId)).toHaveLength(1);
  });

  test('a rescheduled next step closes the previous one', async () => {
    const step = (text: string) => candidate({ type: 'next_step', quote: text, value: { text, dueDate: null, dueText: null } });
    await remember('2026-11-03', [step('rappeler mardi')]);
    await remember('2026-11-10', [step('rappeler dans un mois')], { model: deciding({ operation: 'invalidate', targets: [0], reason: 'The call was pushed back.' }) });

    expect((await currentFacts(db.pool, accountId)).map((f) => f.value_text)).toEqual(['rappeler dans un mois']);
    expect(await factHistory(db.pool, accountId)).toHaveLength(2);
  });

  test("the model cannot invalidate a fact of higher authority: it becomes a conflict", async () => {
    await remember('2026-11-03', [objection('trop cher')], { authority: 'human_note' });
    await remember('2026-11-05', [objection('le prix leur va')], { model: deciding({ operation: 'invalidate', targets: [0], reason: 'They now accept the price.' }) });

    expect((await currentFacts(db.pool, accountId)).map((f) => f.value_text)).toEqual(['trop cher']);
    expect((await decisions())[1]).toMatchObject({ operation: 'ignore', conflict: true });
  });

  test('an answer that points at a fact that does not exist changes nothing and is flagged', async () => {
    await remember('2026-11-03', [objection('trop cher')]);
    await remember('2026-11-05', [objection('pas le temps')], { model: deciding({ operation: 'invalidate', targets: [7], reason: 'x' }) });

    expect(await currentFacts(db.pool, accountId)).toHaveLength(1);
    expect((await decisions())[1]).toMatchObject({ operation: 'ignore', conflict: true });
  });
});

describe('a correction is not a change in the world', () => {
  test('the corrected fact keeps its start date, and the past still shows what we believed', async () => {
    await remember('2026-11-03', [budget(1500)]);
    const [wrong] = await currentFacts(db.pool, accountId);
    const before = clock.now();
    clock.advanceDays(1);

    await correctFact(
      { db: db.pool, clock },
      { factId: wrong!.id, value: { amount: 15000, currency: 'EUR', text: 'Budget de 15000 euros' }, valueText: 'Budget de 15000 euros', reason: 'Misheard: fifteen thousand.' },
    );

    const [corrected] = await currentFacts(db.pool, accountId);
    expect(corrected).toMatchObject({ authority: 'human_note', value: { amount: 15000 } });
    expect(corrected!.valid_from).toEqual(wrong!.valid_from);
    expect(amounts(await factsAsKnownAt(db.pool, accountId, before))).toEqual([1500]);
    expect((await decisions()).at(-1)).toMatchObject({ operation: 'invalidate', decided_by: 'human', reason: 'Misheard: fifteen thousand.' });
  });
});
