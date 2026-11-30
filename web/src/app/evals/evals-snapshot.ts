/**
 * The static file this screen reads, made at build time by `pnpm evals:snapshot`
 * (server/src/evals/snapshot.ts, ADR 0022). The server runs no eval and serves no figure.
 */
export interface ExtractionRun {
  runId: string;
  ranAt: string;
  file: string;
  weightedPrecision: number;
  weightedRecall: number;
  points: { found: number; wrong: number; missed: number };
}

export interface TypeRow {
  type: string;
  weight: number;
  found: number;
  wrong: number;
  missed: number;
  precision: number | null;
  recall: number | null;
}

export interface MemoryVariant {
  name: string;
  shipped: boolean;
  passed: number;
  cases: number;
  results: { id: string; needsModel: boolean; passed: boolean; failures: string[] }[];
}

export interface KnownError {
  id: string;
  area: 'extraction' | 'memory';
  status: 'open' | 'fixed';
  title: string;
  quote: string;
  detail: string;
  issue: string;
}

export interface EvalsSnapshot {
  version: 1;
  generatedAt: string;
  commit: string | null;
  repositoryUrl: string | null;
  extraction: {
    model: string;
    promptVersion: string;
    cases: number;
    rejectedByProofCheck: number;
    thresholds: { weightedPrecision: number; weightedRecall: number; setOn: string; setFrom: string; setAfterSeeingTheScore: boolean };
    replay: ExtractionRun & { precisionAfterOneMoreWrong: number; recallAfterOneMoreMissed: number; byType: TypeRow[] };
    live: (ExtractionRun & { underPrecisionThreshold: boolean; underRecallThreshold: boolean }) | null;
    gap: { facts: { type: string; weight: number; foundInReplay: number; foundLive: number }[]; cause: string | null; postmortem: string | null } | null;
  };
  memory: {
    cases: number;
    gatedCases: number;
    replay: { runId: string; ranAt: string; variants: MemoryVariant[] };
    live: { runId: string; ranAt: string; file: string; variants: { name: string; passed: number; cases: number }[] } | null;
  };
  knownErrors: KnownError[];
  actions: null;
}

type Bag = Record<string, unknown>;
const bag = (v: unknown): v is Bag => typeof v === 'object' && v !== null && !Array.isArray(v);
const score = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const count = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const text = (v: unknown) => typeof v === 'string' && v.length > 0;
const date = (v: unknown) => typeof v === 'string' && !Number.isNaN(Date.parse(v));

/**
 * Checks everything the screen draws. A file that fails is not shown at all: a missing figure
 * must never be drawn as a zero. Returns what is wrong, in words, or the snapshot.
 */
export function readSnapshot(raw: unknown): { snapshot: EvalsSnapshot } | { problem: string } {
  const wrong = (what: string) => ({ problem: what });
  if (!bag(raw)) return wrong('it is not a JSON object');
  if (raw['version'] !== 1) return wrong(`its version is ${JSON.stringify(raw['version'])}, this screen reads version 1`);
  if (!date(raw['generatedAt'])) return wrong('it does not say when it was generated');

  const extraction = raw['extraction'];
  if (!bag(extraction)) return wrong('the extraction figures are missing');
  const thresholds = extraction['thresholds'];
  if (!bag(thresholds) || !score(thresholds['weightedPrecision']) || !score(thresholds['weightedRecall'])) return wrong('the extraction thresholds are missing');
  const run = (r: unknown) => bag(r) && text(r['runId']) && date(r['ranAt']) && score(r['weightedPrecision']) && score(r['weightedRecall']) && bag(r['points']);
  const replay = extraction['replay'];
  if (!run(replay)) return wrong('the replayed extraction scores are missing');
  const replayBag = replay as Bag;
  if (!score(replayBag['precisionAfterOneMoreWrong']) || !score(replayBag['recallAfterOneMoreMissed'])) return wrong('the extraction margins are missing');
  const byType = replayBag['byType'];
  if (!Array.isArray(byType) || byType.length === 0 || !byType.every((t) => bag(t) && text(t['type']) && count(t['weight']) && count(t['found']) && count(t['wrong']) && count(t['missed']))) {
    return wrong('the extraction figures by type of fact are missing');
  }
  if (extraction['live'] !== null && !run(extraction['live'])) return wrong('the live extraction run is malformed');
  if (!count(extraction['cases'])) return wrong('the number of extraction cases is missing');

  const memory = raw['memory'];
  if (!bag(memory) || !count(memory['cases']) || !count(memory['gatedCases'])) return wrong('the memory figures are missing');
  const memoryReplay = memory['replay'];
  const variants = bag(memoryReplay) ? memoryReplay['variants'] : null;
  if (!Array.isArray(variants) || variants.length === 0 || !variants.every((v) => bag(v) && text(v['name']) && count(v['passed']) && count(v['cases']) && Array.isArray(v['results']))) {
    return wrong('the memory results are missing');
  }

  const known = raw['knownErrors'];
  if (!Array.isArray(known) || !known.every((k) => bag(k) && text(k['title']) && text(k['quote']) && text(k['issue']))) return wrong('the known errors are missing');

  return { snapshot: raw as unknown as EvalsSnapshot };
}
