import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { extractFacts } from '../src/extraction/extract-facts.ts';
import type { ModelFact } from '../src/extraction/candidate.ts';
import { scriptedModel } from '../src/ports/model.ts';
import { createTestDb, type TestDb } from './helpers/test-db.ts';

let db: TestDb;
let accountId: string;

beforeAll(async () => {
  db = await createTestDb();
});
afterAll(() => db.dispose());
beforeEach(async () => {
  await db.pool.query('truncate account, source cascade');
  accountId = (
    await db.pool.query(
      `insert into account (display_name, arm, synthetic) values ('Boulangerie synthétique', 'treatment', true) returning id`,
    )
  ).rows[0].id;
  await db.pool.query(`insert into account_key (account_id, kind, value) values ($1, 'place_id', 'ChIJ-synthetic-0001')`, [accountId]);
});

// Synthetic call, dated Tuesday 3 November 2026.
const note = `date: 2026-11-03
account: ChIJ-synthetic-0001
speakers: Martin=us, Mme Durand=prospect
---
Martin: Bonjour Madame Durand, vous aviez deux minutes pour parler de votre site ?
Mme Durand: Oui. On n'a pas de site, juste une page Facebook que ma nièce tient à jour.
Martin: Vous auriez un budget en tête ?
Mme Durand: Pas plus de 1500 euros, et c'est mon mari qui décide pour les dépenses.
Martin: Je vous rappelle mardi prochain avec une proposition.
`;

const fact = (overrides: Partial<ModelFact>): ModelFact => ({
  type: 'objection',
  segment: 1,
  quote: '',
  statement: '',
  attribute: null,
  person_name: null,
  amount: null,
  currency: null,
  date_text: null,
  stage: null,
  confidence: 0.9,
  ...overrides,
});

const run = (facts: ModelFact[]) =>
  extractFacts({ db: db.pool, model: scriptedModel(() => ({ facts })), environment: 'demo' }, { kind: 'call_transcript', raw: note });

describe('a call note is stored with one segment per speaker turn', () => {
  test('segments keep the speaker and their position in the raw note', async () => {
    const { sourceId } = await run([]);
    const { rows } = await db.pool.query(
      'select ordinal, speaker_role, speaker_label, text, start_char, end_char from source_segment where source_id = $1 order by ordinal',
      [sourceId],
    );
    expect(rows).toHaveLength(5);
    expect(rows[1]).toMatchObject({ speaker_role: 'prospect', speaker_label: 'Mme Durand' });
    expect(rows[4]).toMatchObject({ speaker_role: 'us', speaker_label: 'Martin' });
    for (const row of rows) expect(note.slice(row.start_char, row.end_char)).toBe(row.text);
  });

  test('the source is linked to the account and dated by the call, and ingesting it twice stores it once', async () => {
    const first = await run([]);
    const second = await run([]);
    expect(second.sourceId).toBe(first.sourceId);
    const { rows } = await db.pool.query(`select account_id, occurred_at::date::text as day, synthetic from source where kind = 'call_transcript'`);
    expect(rows).toEqual([{ account_id: accountId, day: '2026-11-03', synthetic: true }]);
    expect((await db.pool.query('select count(*) from source_segment')).rows[0].count).toBe('5');
  });
});

describe('every candidate is proven by an exact quote', () => {
  test('a candidate carries its quote, its position, its speaker and its confidence', async () => {
    const { candidates } = await run([
      fact({ type: 'budget', segment: 3, quote: 'Pas plus de 1500 euros', statement: 'Budget maximum de 1500 euros', amount: 1500, currency: 'EUR', confidence: 0.8 }),
    ]);
    expect(candidates).toHaveLength(1);
    const [budget] = candidates;
    expect(budget).toMatchObject({
      type: 'budget',
      attribute: 'budget',
      value: { amount: 1500, currency: 'EUR' },
      segmentOrdinal: 3,
      speakerRole: 'prospect',
      speakerLabel: 'Mme Durand',
      confidence: 0.8,
    });
    const segmentText = 'Pas plus de 1500 euros, et c\'est mon mari qui décide pour les dépenses.';
    expect(segmentText.slice(budget!.quoteStart, budget!.quoteEnd)).toBe('Pas plus de 1500 euros');
  });

  test('a quote that is not in the segment word for word is rejected', async () => {
    const { candidates, rejections } = await run([
      fact({ type: 'budget', segment: 3, quote: 'Pas plus de 2000 euros', statement: 'Budget de 2000 euros', amount: 2000, currency: 'EUR' }),
      fact({ type: 'objection', segment: 1, quote: "On n'a pas besoin de site", statement: 'Ne voit pas le besoin' }),
    ]);
    expect(candidates).toEqual([]);
    expect(rejections.map((r) => r.reason)).toEqual(['quote_not_in_segment', 'quote_not_in_segment']);
  });

  test('a quote that only differs by letter case or apostrophe style is accepted, and what is stored is the source text', async () => {
    const { candidates, rejections } = await run([
      fact({ type: 'objection', segment: 1, quote: 'on n\u2019a pas de site', statement: 'Pas de site' }),
    ]);
    expect(rejections).toEqual([]);
    expect(candidates[0]!.quote).toBe("On n'a pas de site");
  });

  test('a quote from another segment, an empty quote or an unknown segment is rejected', async () => {
    const { candidates, rejections } = await run([
      fact({ type: 'objection', segment: 0, quote: 'Pas plus de 1500 euros', statement: 'x' }),
      fact({ type: 'objection', segment: 1, quote: '  ', statement: 'x' }),
      fact({ type: 'objection', segment: 42, quote: 'Oui', statement: 'x' }),
    ]);
    expect(candidates).toEqual([]);
    expect(rejections.map((r) => r.reason)).toEqual(['quote_not_in_segment', 'empty_quote', 'unknown_segment']);
  });

  test('a fact missing the field its type needs is rejected', async () => {
    const { rejections } = await run([
      fact({ type: 'budget', segment: 3, quote: 'Pas plus de 1500 euros', statement: 'Budget' }),
      fact({ type: 'decision_maker', segment: 3, quote: "c'est mon mari qui décide", statement: 'Le mari décide' }),
      fact({ type: 'icp_attribute', segment: 1, quote: "On n'a pas de site", statement: 'Pas de site' }),
      fact({ type: 'status', segment: 1, quote: 'Oui', statement: 'Curieuse' }),
    ]);
    expect(rejections.map((r) => r.reason)).toEqual(['missing_field', 'missing_field', 'missing_field', 'missing_field']);
  });
});

describe('typed facts', () => {
  test('a next step said as "mardi prochain" on 3 November is due on 10 November', async () => {
    const { candidates } = await run([
      fact({ type: 'next_step', segment: 4, quote: 'Je vous rappelle mardi prochain avec une proposition', statement: 'Rappeler avec une proposition', date_text: 'mardi prochain' }),
    ]);
    expect(candidates[0]).toMatchObject({
      type: 'next_step',
      speakerRole: 'us',
      value: { dueDate: '2026-11-10', dueText: 'mardi prochain' },
    });
  });

  test('when the model trims the date expression, the date is resolved from the quote', async () => {
    const { candidates } = await run([
      fact({ type: 'next_step', segment: 4, quote: 'Je vous rappelle mardi prochain avec une proposition', statement: 'Rappeler', date_text: 'prochain' }),
    ]);
    expect(candidates[0]!.value).toMatchObject({ dueDate: '2026-11-10' });
  });

  test('a next step with a date that cannot be resolved keeps the words and no date', async () => {
    const { candidates } = await run([
      fact({ type: 'next_step', segment: 4, quote: 'Je vous rappelle', statement: 'Rappeler', date_text: 'quand ce sera plus calme' }),
    ]);
    expect(candidates[0]!.value).toMatchObject({ dueDate: null, dueText: 'quand ce sera plus calme' });
  });

  test('an ideal-customer attribute is keyed by its attribute, a decision maker by name', async () => {
    const { candidates } = await run([
      fact({ type: 'icp_attribute', segment: 1, quote: "On n'a pas de site", statement: "N'a pas de site web", attribute: 'has_website' }),
      fact({ type: 'decision_maker', segment: 3, quote: "c'est mon mari qui décide", statement: 'Le mari décide des dépenses', person_name: 'M. Durand' }),
    ]);
    expect(candidates.map((c) => [c.type, c.attribute])).toEqual([
      ['icp_attribute', 'has_website'],
      ['decision_maker', 'decision_maker'],
    ]);
    expect(candidates[1]!.value).toMatchObject({ name: 'M. Durand' });
  });
});

describe('what the model is given', () => {
  test('numbered segments with their speaker, and the date of the call', async () => {
    const model = scriptedModel(() => ({ facts: [] }));
    await extractFacts({ db: db.pool, model, environment: 'demo' }, { kind: 'call_transcript', raw: note });
    const [request] = model.requests;
    expect(request!.prompt).toContain('[1] Mme Durand (prospect): Oui.');
    expect(request!.prompt).toContain('2026-11-03');
    expect(request!.functionId).toBe('extract-facts');
  });

  test('a note for an account we do not know is refused with a way to fix it', async () => {
    await expect(
      extractFacts(
        { db: db.pool, model: scriptedModel(() => ({ facts: [] })), environment: 'demo' },
        { kind: 'call_transcript', raw: note.replace('ChIJ-synthetic-0001', 'ChIJ-unknown') },
      ),
    ).rejects.toThrow(/No account has the place ID "ChIJ-unknown".*ingest/i);
  });
});
