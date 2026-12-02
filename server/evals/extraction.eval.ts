/**
 * Extraction eval: precision and recall per fact type on the annotated synthetic cases.
 *
 *   pnpm eval:extraction          replays recorded model responses (free, deterministic, CI)
 *   pnpm eval:extraction:record   calls the live model, inside the token budget, and records
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { groqModel } from '../src/adapters/groq-model.ts';
import { recordingModel, replayModel } from '../src/adapters/replay-model.ts';
import { assertSyntheticOnly, type Environment } from '../src/environment.ts';
import { budgetedModel } from '../src/evals/budget.ts';
import { loadExtractionCases, loadKnownExtractionErrors } from '../src/evals/extraction-cases.ts';
import { matches, scoreExtraction } from '../src/evals/extraction-score.ts';
import { settleKnownErrors } from '../src/evals/known-errors.ts';
import { EXTRACTION_PROMPT_VERSION, extractFacts } from '../src/extraction/extract-facts.ts';
import type { StructuredModel } from '../src/ports/model.ts';
import { createTestDb, type TestDb } from '../test/helpers/test-db.ts';

assertSyntheticOnly((process.env.GTM_ENV ?? 'demo') as Environment, 'extraction eval');

const mode = process.env.EVAL_MODE === 'record' ? 'record' : 'replay';
const here = new URL('./', import.meta.url);
const recordings = new URL('extraction/recordings/', here).pathname;
const thresholdsFile = new URL('extraction/thresholds.json', here);

function liveModel() {
  if (!process.env.GROQ_API_KEY) throw new Error('Recording needs GROQ_API_KEY in .env.');
  const live = groqModel({ recordContent: true });
  return budgetedModel(live, {
    // Defaults leave a margin under Groq's published 8,000 per minute and 200,000 per day.
    tokensPerMinute: Number(process.env.EVAL_TOKENS_PER_MINUTE ?? 6400),
    tokensPerRun: Number(process.env.EVAL_TOKENS_PER_RUN ?? 150_000),
  });
}

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(() => db?.dispose());

test(`extraction (${mode})`, async () => {
  const cases = await loadExtractionCases();
  const budgeted = mode === 'record' ? liveModel() : undefined;
  const model: StructuredModel = budgeted ? recordingModel(budgeted, recordings) : replayModel(recordings);

  const results = [];
  let modelName = '';
  let inputTokens = 0;
  let outputTokens = 0;
  let rejected = 0;
  for (const c of cases) {
    const account = await db.pool.query<{ id: string }>(
      `insert into account (display_name, arm, synthetic) values ($1, 'treatment', true) returning id`,
      [c.id],
    );
    await db.pool.query(`insert into account_key (account_id, kind, value) values ($1, 'place_id', $2)`, [account.rows[0]!.id, c.placeId]);

    const extraction = await extractFacts({ db: db.pool, model, environment: 'demo' }, { kind: c.kind, raw: c.raw });
    results.push({ id: c.id, predicted: extraction.candidates, expected: c.expected, rejections: extraction.rejections });
    modelName = extraction.model;
    inputTokens += extraction.usage.inputTokens;
    outputTokens += extraction.usage.outputTokens;
    rejected += extraction.rejections.length;
  }

  const score = scoreExtraction(results);
  const runId = `extraction-${mode}-${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`;
  const report = {
    runId,
    mode,
    model: modelName,
    promptVersion: EXTRACTION_PROMPT_VERSION,
    cases: cases.length,
    requests: cases.length,
    inputTokens,
    outputTokens,
    tokensPerRequest: (inputTokens + outputTokens) / cases.length,
    rejectedByProofCheck: rejected,
    score,
  };
  console.table(
    Object.entries(score.byType).map(([type, s]) => ({ type, tp: s.truePositives, fp: s.falsePositives, fn: s.falseNegatives, precision: s.precision, recall: s.recall })),
  );
  console.log(JSON.stringify({ ...report, score: { weightedPrecision: score.weightedPrecision, weightedRecall: score.weightedRecall } }, null, 2));

  // Live runs are kept: they are the source of the numbers in docs/metrics.md.
  // A replay only leaves its last result in a git-ignored folder, for reading.
  const out = mode === 'record' ? new URL(`results/${runId}.json`, here) : new URL('.last/extraction-replay.json', here);
  await mkdir(new URL('.', out), { recursive: true });
  await writeFile(out, `${JSON.stringify({ ...report, perCase: results }, null, 2)}\n`);

  // Thresholds are set from a recorded run, never guessed. Until one exists, the eval only reports.
  if (existsSync(thresholdsFile)) {
    const thresholds = JSON.parse(await readFile(thresholdsFile, 'utf8')) as { weightedPrecision: number; weightedRecall: number };
    expect(score.weightedPrecision).toBeGreaterThanOrEqual(thresholds.weightedPrecision);
    expect(score.weightedRecall).toBeGreaterThanOrEqual(thresholds.weightedRecall);
  }
});

/**
 * Errors the model was seen to make, one file each, tracked by a ticket. They stay out of the
 * scored cases so the precision and recall above remain comparable from run to run.
 * An open error must still be there, a fixed one must stay away. On a replay either surprise
 * fails, so the file and its ticket are updated by a person instead of drifting. On a live run
 * the surprise is reported and the run does not fail (see settleKnownErrors).
 */
test(`known extraction errors (${mode})`, async () => {
  const known = await loadKnownExtractionErrors();
  const model: StructuredModel = mode === 'record' ? recordingModel(liveModel(), recordings) : replayModel(recordings);

  const rows = [];
  for (const c of known) {
    const account = await db.pool.query<{ id: string }>(`insert into account (display_name, arm, synthetic) values ($1, 'treatment', true) returning id`, [c.id]);
    await db.pool.query(`insert into account_key (account_id, kind, value) values ($1, 'place_id', $2)`, [account.rows[0]!.id, c.placeId]);
    const extraction = await extractFacts({ db: db.pool, model, environment: 'demo' }, { kind: c.kind, raw: c.raw });
    for (const unexpected of c.unexpected) {
      const stillThere = extraction.candidates.some((candidate) => matches(candidate, unexpected));
      rows.push({ id: c.id, type: unexpected.type, declared: c.status, observed: stillThere ? ('open' as const) : ('fixed' as const), issue: c.issue });
    }
  }
  console.table(rows);
  settleKnownErrors(mode, rows);
});
