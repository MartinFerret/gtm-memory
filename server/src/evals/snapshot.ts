import { errorWeights } from './extraction-score.ts';

/**
 * The eval figures the Evals screen shows, as one static file made at build time (ADR 0022).
 * Nothing here runs a model or a database: it only puts side by side the result of the replay
 * that just ran, the last run recorded live, the thresholds and the known errors.
 */

export interface TypeCounts {
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  precision: number | null;
  recall: number | null;
}

/** An extraction result file, as written by evals/extraction.eval.ts. */
export interface ExtractionRunFile {
  runId: string;
  mode: 'replay' | 'record';
  model: string;
  promptVersion: string;
  cases: number;
  rejectedByProofCheck: number;
  score: { byType: Record<string, TypeCounts>; weightedPrecision: number | null; weightedRecall: number | null };
}

/** A memory result file, as written by evals/memory.eval.ts. */
export interface MemoryRunFile {
  runId: string;
  scope: string;
  mode: 'replay' | 'record';
  results: Record<string, { id: string; kind: string; passed: boolean; failures: string[] }[]>;
}

export interface ThresholdsFile {
  weightedPrecision: number;
  weightedRecall: number;
  /** The day the thresholds were written down, and the live run whose replay they were read from. */
  setOn: string;
  setFrom: string;
  /** True when they were chosen after seeing the score they gate. */
  setAfterSeeingTheScore: boolean;
}

/** Why the replay of a live run does not score like the live run itself. Written by hand, for one run. */
export interface LiveVsReplayNote {
  liveRun: string;
  cause: string;
  postmortem: string;
}

export interface KnownError {
  id: string;
  area: 'extraction' | 'memory';
  status: 'open' | 'fixed';
  title: string;
  quote: string;
  detail: string;
  /** A ticket path in the repository, or the address of an issue. */
  issue: string;
}

export interface ExtractionRun {
  runId: string;
  /** When the run was made, from its ID. */
  ranAt: string;
  /** Where the run can be read in the repository. */
  file: string;
  weightedPrecision: number;
  weightedRecall: number;
  /** Weighted points: a fact counts for the weight of its type. */
  points: { found: number; wrong: number; missed: number };
}

export interface EvalsSnapshot {
  version: 1;
  generatedAt: string;
  /** The commit the snapshot was built from. Null when it could not be told. */
  commit: string | null;
  repositoryUrl: string | null;
  extraction: {
    model: string;
    promptVersion: string;
    cases: number;
    rejectedByProofCheck: number;
    thresholds: ThresholdsFile;
    replay: ExtractionRun & {
      /** The best the score can be after one more error of the lightest type. */
      precisionAfterOneMoreWrong: number;
      recallAfterOneMoreMissed: number;
      byType: { type: string; weight: number; found: number; wrong: number; missed: number; precision: number | null; recall: number | null }[];
    };
    live: (ExtractionRun & { underPrecisionThreshold: boolean; underRecallThreshold: boolean }) | null;
    /** Types of fact that the live run and its replay do not count alike, in weighted facts found. */
    gap: { facts: { type: string; weight: number; foundInReplay: number; foundLive: number }[]; cause: string | null; postmortem: string | null } | null;
  };
  memory: {
    cases: number;
    /** Cases that involve no model. CI requires the shipped design to pass every one of them. */
    gatedCases: number;
    replay: { runId: string; ranAt: string; variants: MemoryVariantResult[] };
    live: { runId: string; ranAt: string; file: string; variants: { name: string; passed: number; cases: number }[] } | null;
  };
  knownErrors: KnownError[];
  /** No action eval has been run yet. */
  actions: null;
}

export interface MemoryVariantResult {
  name: string;
  shipped: boolean;
  passed: number;
  cases: number;
  results: { id: string; needsModel: boolean; passed: boolean; failures: string[] }[];
}

export class SnapshotInputError extends Error {
  override name = 'SnapshotInputError';
}

const SHIPPED_VARIANT = 'explicit update step';

/** "extraction-record-20261128T181659Z" was made on 2026-11-28T18:16:59Z. */
export function ranAt(runId: string): string {
  const m = /(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(runId);
  if (!m) throw new SnapshotInputError(`Run ID "${runId}" does not end with a timestamp.`);
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`;
}

function points(run: ExtractionRunFile): { found: number; wrong: number; missed: number } {
  let found = 0;
  let wrong = 0;
  let missed = 0;
  for (const [type, c] of Object.entries(run.score.byType)) {
    const weight = (errorWeights as Record<string, number>)[type];
    if (weight === undefined) throw new SnapshotInputError(`Run ${run.runId} scores an unknown fact type: ${type}.`);
    found += weight * c.truePositives;
    wrong += weight * c.falsePositives;
    missed += weight * c.falseNegatives;
  }
  return { found, wrong, missed };
}

function extractionRun(run: ExtractionRunFile, file: string): ExtractionRun {
  const { weightedPrecision, weightedRecall } = run.score;
  if (typeof weightedPrecision !== 'number' || typeof weightedRecall !== 'number') {
    throw new SnapshotInputError(`Run ${run.runId} has no weighted precision or recall: nothing was scored.`);
  }
  return { runId: run.runId, ranAt: ranAt(run.runId), file, weightedPrecision, weightedRecall, points: points(run) };
}

export interface SnapshotInputs {
  generatedAt: string;
  commit: string | null;
  repositoryUrl: string | null;
  thresholds: ThresholdsFile;
  extractionReplay: ExtractionRunFile;
  /** The last extraction run recorded live, with its path in the repository. */
  extractionLive: { run: ExtractionRunFile; file: string } | null;
  liveVsReplay: LiveVsReplayNote | null;
  memoryReplay: MemoryRunFile;
  memoryLive: { run: MemoryRunFile; file: string } | null;
  /** Which memory cases involve a model. */
  memoryCases: { id: string; needsModel: boolean }[];
  knownErrors: KnownError[];
}

export function buildSnapshot(input: SnapshotInputs): EvalsSnapshot {
  const { thresholds } = input;
  if (input.extractionReplay.mode !== 'replay') throw new SnapshotInputError('The extraction replay file is not a replay.');
  if (input.memoryReplay.mode !== 'replay' || input.memoryReplay.scope !== 'all') {
    throw new SnapshotInputError('The memory replay file is not a replay of all cases. Run "pnpm eval:memory:all" first.');
  }

  const replay = extractionRun(input.extractionReplay, 'server/evals/extraction/recordings/');
  const lightest = Math.min(...Object.values(errorWeights));
  const p = replay.points;
  const byType = Object.entries(input.extractionReplay.score.byType)
    .map(([type, c]) => ({
      type, weight: (errorWeights as Record<string, number>)[type]!, found: c.truePositives, wrong: c.falsePositives, missed: c.falseNegatives,
      precision: c.precision, recall: c.recall,
    }))
    .sort((a, b) => b.weight - a.weight || a.type.localeCompare(b.type));

  const live = input.extractionLive ? extractionRun(input.extractionLive.run, input.extractionLive.file) : null;
  let gap: EvalsSnapshot['extraction']['gap'] = null;
  if (live && input.extractionLive) {
    const liveTypes = input.extractionLive.run.score.byType;
    const facts = byType
      .map((t) => ({ type: t.type, weight: t.weight, foundInReplay: t.found, foundLive: liveTypes[t.type]?.truePositives ?? 0 }))
      .filter((t) => t.foundInReplay !== t.foundLive);
    // The hand-written cause only speaks for the run it was written about.
    const note = input.liveVsReplay?.liveRun === live.runId ? input.liveVsReplay : null;
    if (facts.length > 0) gap = { facts, cause: note?.cause ?? null, postmortem: note?.postmortem ?? null };
  }

  const needsModel = new Map(input.memoryCases.map((c) => [c.id, c.needsModel]));
  const variants: MemoryVariantResult[] = Object.entries(input.memoryReplay.results).map(([name, results]) => ({
    name,
    shipped: name === SHIPPED_VARIANT,
    passed: results.filter((r) => r.passed).length,
    cases: results.length,
    results: results.map((r) => {
      const model = needsModel.get(r.id);
      if (model === undefined) throw new SnapshotInputError(`Memory result for an unknown case: ${r.id}.`);
      return { id: r.id, needsModel: model, passed: r.passed, failures: r.failures };
    }),
  }));
  const shipped = variants.find((v) => v.shipped);
  if (!shipped) throw new SnapshotInputError(`The memory replay has no "${SHIPPED_VARIANT}" variant.`);

  return {
    version: 1,
    generatedAt: input.generatedAt,
    commit: input.commit,
    repositoryUrl: input.repositoryUrl,
    extraction: {
      model: input.extractionReplay.model,
      promptVersion: input.extractionReplay.promptVersion,
      cases: input.extractionReplay.cases,
      rejectedByProofCheck: input.extractionReplay.rejectedByProofCheck,
      thresholds: {
        weightedPrecision: thresholds.weightedPrecision, weightedRecall: thresholds.weightedRecall,
        setOn: thresholds.setOn, setFrom: thresholds.setFrom, setAfterSeeingTheScore: thresholds.setAfterSeeingTheScore,
      },
      replay: {
        ...replay,
        precisionAfterOneMoreWrong: p.found / (p.found + p.wrong + lightest),
        recallAfterOneMoreMissed: (p.found - lightest) / (p.found + p.missed),
        byType,
      },
      live: live && {
        ...live,
        underPrecisionThreshold: live.weightedPrecision < thresholds.weightedPrecision,
        underRecallThreshold: live.weightedRecall < thresholds.weightedRecall,
      },
      gap,
    },
    memory: {
      cases: shipped.cases,
      gatedCases: shipped.results.filter((r) => !r.needsModel).length,
      replay: { runId: input.memoryReplay.runId, ranAt: ranAt(input.memoryReplay.runId), variants },
      live: input.memoryLive && {
        runId: input.memoryLive.run.runId,
        ranAt: ranAt(input.memoryLive.run.runId),
        file: input.memoryLive.file,
        variants: Object.entries(input.memoryLive.run.results).map(([name, rs]) => ({ name, passed: rs.filter((r) => r.passed).length, cases: rs.length })),
      },
    },
    knownErrors: input.knownErrors,
    actions: null,
  };
}

/**
 * The commit of a checkout, read from its .git directory without the git program, so it also
 * works in an image build where only HEAD and the refs are copied. Null when it cannot be told.
 */
export function commitOf(read: (path: string) => string | null): string | null {
  const head = read('HEAD')?.trim();
  if (!head) return null;
  if (/^[0-9a-f]{40}$/.test(head)) return head;
  const ref = /^ref: (.+)$/.exec(head)?.[1];
  if (!ref) return null;
  const loose = read(ref)?.trim();
  if (loose && /^[0-9a-f]{40}$/.test(loose)) return loose;
  const packed = read('packed-refs')?.split('\n').find((line) => line.endsWith(` ${ref}`));
  return packed ? packed.slice(0, 40) : null;
}
