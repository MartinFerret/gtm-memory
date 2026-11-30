import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { memoryCases } from '../src/evals/memory-cases.ts';
import { buildSnapshot, commitOf, ranAt, SnapshotInputError, type ExtractionRunFile, type MemoryRunFile, type SnapshotInputs, type ThresholdsFile } from '../src/evals/snapshot.ts';

const read = <T>(path: string) => JSON.parse(readFileSync(new URL(`../evals/${path}`, import.meta.url), 'utf8')) as T;
const live = read<ExtractionRunFile>('results/extraction-record-20261128T181659Z.json');
const memoryLive = read<MemoryRunFile>('results/memory-all-record-20261128T181802Z.json');
const thresholds = read<ThresholdsFile>('extraction/thresholds.json');

/** The replay of the live run after the weekday fix: one more next step is found, one fewer is wrong or missed. */
const replay: ExtractionRunFile = {
  ...live, runId: 'extraction-replay-20261130T175210Z', mode: 'replay',
  score: {
    byType: { ...live.score.byType, next_step: { truePositives: 8, falsePositives: 1, falseNegatives: 0, precision: 8 / 9, recall: 1 } },
    weightedPrecision: 79 / 92, weightedRecall: 79 / 95,
  },
};
const inputs = (over: Partial<SnapshotInputs> = {}): SnapshotInputs => ({
  generatedAt: '2026-11-30T18:00:00.000Z', commit: 'a'.repeat(40), repositoryUrl: 'https://example.test/repo', thresholds,
  extractionReplay: replay, extractionLive: { run: live, file: 'server/evals/results/extraction-record-20261128T181659Z.json' },
  liveVsReplay: { liveRun: live.runId, cause: 'A fix in our date code.', postmortem: 'docs/postmortems/x.md' },
  memoryReplay: { ...memoryLive, runId: 'memory-all-replay-20261130T175211Z', mode: 'replay' },
  memoryLive: { run: memoryLive, file: 'server/evals/results/memory-all-record-20261128T181802Z.json' },
  memoryCases: memoryCases.map((c) => ({ id: c.id, needsModel: c.needsModel })),
  knownErrors: [],
  ...over,
});

test('the snapshot says where it comes from: commit, date of generation, date and file of each run', () => {
  const s = buildSnapshot(inputs());
  expect(s).toMatchObject({ version: 1, generatedAt: '2026-11-30T18:00:00.000Z', commit: 'a'.repeat(40) });
  expect(s.extraction.replay).toMatchObject({ ranAt: '2026-11-30T17:52:10Z', file: 'server/evals/extraction/recordings/' });
  expect(s.extraction.live).toMatchObject({ runId: 'extraction-record-20261128T181659Z', ranAt: '2026-11-28T18:16:59Z', file: 'server/evals/results/extraction-record-20261128T181659Z.json' });
  expect(s.memory.live).toMatchObject({ ranAt: '2026-11-28T18:18:02Z', file: 'server/evals/results/memory-all-record-20261128T181802Z.json' });
});

test('scores are carried as they are, next to their thresholds, in weighted points', () => {
  const { extraction } = buildSnapshot(inputs());
  expect(extraction.thresholds).toMatchObject({ weightedPrecision: 0.85, weightedRecall: 0.83, setAfterSeeingTheScore: true });
  expect(extraction.replay.points).toEqual({ found: 79, wrong: 13, missed: 16 });
  expect(extraction.replay.weightedPrecision).toBe(79 / 92);
  expect(extraction.replay.weightedRecall).toBe(79 / 95);
  expect(extraction.live!.points).toEqual({ found: 76, wrong: 16, missed: 19 });
});

test('both margins are one fact wide: one more wrong fact, or one more missed, goes under the threshold', () => {
  const { extraction } = buildSnapshot(inputs());
  expect(extraction.replay.precisionAfterOneMoreWrong).toBe(79 / 93);
  expect(extraction.replay.precisionAfterOneMoreWrong).toBeLessThan(extraction.thresholds.weightedPrecision);
  expect(extraction.replay.recallAfterOneMoreMissed).toBe(78 / 95);
  expect(extraction.replay.recallAfterOneMoreMissed).toBeLessThan(extraction.thresholds.weightedRecall);
});

test('the live run is said to be under both thresholds, and the gap is one next step of weight 3', () => {
  const { extraction } = buildSnapshot(inputs());
  expect(extraction.live).toMatchObject({ weightedPrecision: 76 / 92, weightedRecall: 0.8, underPrecisionThreshold: true, underRecallThreshold: true });
  expect(extraction.gap).toEqual({ facts: [{ type: 'next_step', weight: 3, foundInReplay: 8, foundLive: 7 }], cause: 'A fix in our date code.', postmortem: 'docs/postmortems/x.md' });
});

test('a cause written for another live run is not reused: the gap is shown unexplained', () => {
  const s = buildSnapshot(inputs({ liveVsReplay: { liveRun: 'extraction-record-20270101T000000Z', cause: 'Something else.', postmortem: 'p.md' } }));
  expect(s.extraction.gap).toMatchObject({ cause: null, postmortem: null });
});

test('memory: each design with its cases one by one, and the number of cases CI imposes', () => {
  const { memory } = buildSnapshot(inputs());
  expect(memory).toMatchObject({ cases: 14, gatedCases: 8 });
  expect(memory.replay.variants.map((v) => [v.name, v.shipped, v.passed, v.cases])).toEqual([
    ['explicit update step', true, 13, 14],
    ['add-only, resolved at read time', false, 9, 14],
  ]);
  expect(memory.replay.variants[0]!.results.filter((r) => !r.passed)).toEqual([
    { id: 'J5-sector-said-again', needsModel: true, passed: false, failures: ['a conflict was raised where sources agree'] },
  ]);
});

test('a run file that scored nothing, or is not a replay, is refused instead of written as zeros', () => {
  const empty = { ...replay, score: { byType: {}, weightedPrecision: null, weightedRecall: null } };
  expect(() => buildSnapshot(inputs({ extractionReplay: empty }))).toThrow(SnapshotInputError);
  expect(() => buildSnapshot(inputs({ extractionReplay: live }))).toThrow(/not a replay/);
  expect(() => buildSnapshot(inputs({ memoryReplay: memoryLive }))).toThrow(/not a replay/);
  expect(() => ranAt('extraction-replay')).toThrow(SnapshotInputError);
});

test('no live run yet: the snapshot has the replay only', () => {
  const s = buildSnapshot(inputs({ extractionLive: null, memoryLive: null }));
  expect(s.extraction.live).toBeNull();
  expect(s.extraction.gap).toBeNull();
  expect(s.memory.live).toBeNull();
});

test('the commit is read from the .git directory without the git program: branch, packed ref, detached head, or unknown', () => {
  const sha = 'b'.repeat(40);
  const files = (f: Record<string, string>) => (path: string) => f[path] ?? null;
  expect(commitOf(files({ HEAD: 'ref: refs/heads/main\n', 'refs/heads/main': `${sha}\n` }))).toBe(sha);
  expect(commitOf(files({ HEAD: 'ref: refs/heads/main\n', 'packed-refs': `# pack-refs\n${sha} refs/heads/main\n` }))).toBe(sha);
  expect(commitOf(files({ HEAD: `${sha}\n` }))).toBe(sha);
  expect(commitOf(files({}))).toBeNull();
});
