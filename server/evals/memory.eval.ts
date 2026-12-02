/**
 * Memory eval: the explicit update step against add-only with resolution at read time, on
 * the same cases (ADR 0004).
 *
 *   pnpm eval:memory                 deterministic cases only: no model involved
 *   pnpm eval:memory:all             all cases, replaying recorded model answers
 *   pnpm eval:memory:record          all cases against the live model, recorded
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { groqModel } from '../src/adapters/groq-model.ts';
import { recordingModel, replayModel } from '../src/adapters/replay-model.ts';
import { assertSyntheticOnly, type Environment } from '../src/environment.ts';
import { budgetedModel } from '../src/evals/budget.ts';
import { settleKnownErrors } from '../src/evals/known-errors.ts';
import { memoryCases } from '../src/evals/memory-cases.ts';
import { addOnly, explicitUpdate, grade, type CaseResult, type MemoryVariant } from '../src/evals/memory-variants.ts';
import { fixedClock } from '../src/ports/clock.ts';
import { scriptedModel, type StructuredModel } from '../src/ports/model.ts';
import { createTestDb, type TestDb } from '../test/helpers/test-db.ts';

assertSyntheticOnly((process.env.GTM_ENV ?? 'demo') as Environment, 'memory eval');

const scope = process.env.MEMORY_EVAL_SCOPE === 'all' ? 'all' : 'deterministic';
const mode = process.env.EVAL_MODE === 'record' ? 'record' : 'replay';
const here = new URL('./', import.meta.url);
const recordings = new URL('memory/recordings/', here).pathname;

function model(): StructuredModel {
  if (scope === 'deterministic') {
    return scriptedModel(() => {
      throw new Error('A deterministic case asked the model: it is not deterministic.');
    });
  }
  if (mode === 'replay') return replayModel(recordings);
  if (!process.env.GROQ_API_KEY) throw new Error('Recording needs GROQ_API_KEY in .env.');
  const live = groqModel({ recordContent: true });
  return recordingModel(
    budgetedModel(live, { tokensPerMinute: Number(process.env.EVAL_TOKENS_PER_MINUTE ?? 6400), tokensPerRun: Number(process.env.EVAL_TOKENS_PER_RUN ?? 150_000) }),
    recordings,
  );
}

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(() => db?.dispose());

test(`memory variants (${scope}, ${scope === 'deterministic' ? 'no model' : mode})`, async () => {
  const clock = fixedClock('2026-11-20T09:00:00Z');
  const cases = memoryCases.filter((c) => !c.knownError && (scope === 'all' || !c.needsModel));
  const variants: MemoryVariant[] = [explicitUpdate({ model: model(), clock }), addOnly({ clock })];

  const results: Record<string, CaseResult[]> = {};
  for (const variant of variants) {
    results[variant.name] = [];
    for (const c of cases) {
      const account = await db.pool.query<{ id: string }>(`insert into account (display_name, arm, synthetic) values ($1, 'treatment', true) returning id`, [`${variant.name} / ${c.id}`]);
      results[variant.name]!.push(grade(c, await variant.run(db.pool, account.rows[0]!.id, c.steps)));
    }
  }

  const runId = `memory-${scope}-${mode}-${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`;
  const summary = Object.fromEntries(Object.entries(results).map(([name, rs]) => [name, { passed: rs.filter((r) => r.passed).length, cases: rs.length }]));
  console.table(cases.map((c, i) => ({ case: c.id, kind: c.kind, ...Object.fromEntries(Object.entries(results).map(([name, rs]) => [name, rs[i]!.passed ? 'pass' : 'FAIL'])) })));
  for (const [name, rs] of Object.entries(results)) for (const r of rs.filter((x) => !x.passed)) console.log(`${name} / ${r.id}: ${r.failures.join(' | ')}`);
  console.log(JSON.stringify({ runId, scope, mode, summary }, null, 2));

  // Live runs are kept as the source of the numbers in docs/metrics.md; other runs only leave their last result, git-ignored.
  const out = mode === 'record' && scope === 'all' ? new URL(`results/${runId}.json`, here) : new URL(`.last/memory-${scope}.json`, here);
  await mkdir(new URL('.', out), { recursive: true });
  await writeFile(out, `${JSON.stringify({ runId, scope, mode, summary, results }, null, 2)}\n`);

  // The memory we ship must hold on every deterministic case. The comparison itself is reported, not asserted.
  const shipped = results['explicit update step']!;
  expect(shipped.filter((r) => !r.passed && !memoryCases.find((c) => c.id === r.id)!.needsModel)).toEqual([]);
});

/**
 * Errors the shipped memory was seen to make, each tracked by a ticket. An open error must
 * still be there and a fixed one must stay away. On a replay either surprise fails, so the case
 * and its ticket are updated by a person. On a live run the surprise is reported and the run does
 * not fail (see settleKnownErrors).
 */
test.runIf(scope === 'all')(`known memory errors (${mode})`, async () => {
  const clock = fixedClock('2026-11-20T09:00:00Z');
  const shipped = explicitUpdate({ model: model(), clock });
  const rows = [];
  for (const c of memoryCases.filter((k) => k.knownError)) {
    const account = await db.pool.query<{ id: string }>(`insert into account (display_name, arm, synthetic) values ($1, 'treatment', true) returning id`, [`known / ${c.id}`]);
    const result = grade(c, await shipped.run(db.pool, account.rows[0]!.id, c.steps));
    rows.push({ id: c.id, declared: c.knownError!.status, observed: result.passed ? ('fixed' as const) : ('open' as const), issue: c.knownError!.issue, detail: result.failures.join(' | ') });
  }
  console.table(rows);
  settleKnownErrors(mode, rows);
});
