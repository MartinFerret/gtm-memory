/**
 * Writes the static file the Evals screen reads (ADR 0022).
 *
 *   pnpm evals:snapshot                      from the repository root: replays, then writes
 *   node src/evals/snapshot-cli.ts [out]     only writes, from the replay that just ran
 *
 * It reads what the replay left in evals/.last/, the last runs recorded live in evals/results/,
 * the thresholds and the known errors. It calls no model and no database.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadKnownExtractionErrors } from './extraction-cases.ts';
import { memoryCases } from './memory-cases.ts';
import { buildSnapshot, commitOf, SnapshotInputError, type ExtractionRunFile, type KnownError, type LiveVsReplayNote, type MemoryRunFile, type ThresholdsFile } from './snapshot.ts';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const evals = resolve(root, 'server/evals');
const out = resolve(process.argv[2] ?? resolve(root, 'web/public/evals-snapshot.json'));

function json<T>(path: string, hint: string): T {
  if (!existsSync(path)) throw new SnapshotInputError(`${path} does not exist. ${hint}`);
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/** The last run recorded live: run IDs end with their timestamp, so the last name is the latest. */
function lastLive<T>(prefix: string): { run: T; file: string } | null {
  const name = readdirSync(resolve(evals, 'results')).filter((f) => f.startsWith(prefix) && f.endsWith('.json')).sort().at(-1);
  return name ? { run: json<T>(resolve(evals, 'results', name), ''), file: `server/evals/results/${name}` } : null;
}

const replayHint = 'Run "pnpm evals:snapshot" from the repository root: it replays the recordings first.';
const knownExtraction: KnownError[] = (await loadKnownExtractionErrors()).map((k) => ({
  id: k.id, area: 'extraction', status: k.status, title: k.title, quote: k.unexpected[0]!.evidence as string, detail: k.unexpected[0]!.why, issue: k.issue,
}));
const knownMemory: KnownError[] = memoryCases
  .filter((c) => c.knownError)
  .map((c) => ({ id: c.id, area: 'memory', status: c.knownError!.status, title: c.knownError!.title, quote: c.knownError!.quote, detail: c.knownError!.why, issue: c.knownError!.issue }));

const read = (path: string) => {
  const file = resolve(process.env.SNAPSHOT_GIT_DIR ?? resolve(root, '.git'), path);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
};
const repository = (json<{ repository?: string }>(resolve(root, 'package.json'), '').repository ?? null);

const snapshot = buildSnapshot({
  generatedAt: new Date().toISOString(),
  commit: process.env.GIT_COMMIT || process.env.GITHUB_SHA || commitOf(read),
  repositoryUrl: repository,
  thresholds: json<ThresholdsFile>(resolve(evals, 'extraction/thresholds.json'), ''),
  extractionReplay: json<ExtractionRunFile>(resolve(evals, '.last/extraction-replay.json'), replayHint),
  extractionLive: lastLive<ExtractionRunFile>('extraction-record-'),
  liveVsReplay: json<LiveVsReplayNote>(resolve(evals, 'extraction/live-vs-replay.json'), ''),
  memoryReplay: json<MemoryRunFile>(resolve(evals, '.last/memory-all.json'), replayHint),
  memoryLive: lastLive<MemoryRunFile>('memory-all-record-'),
  memoryCases: memoryCases.map((c) => ({ id: c.id, needsModel: c.needsModel })),
  knownErrors: [...knownExtraction, ...knownMemory],
});

await mkdir(dirname(out), { recursive: true });
await writeFile(out, `${JSON.stringify(snapshot, null, 2)}\n`);
console.log(`evals snapshot written to ${out} (commit ${snapshot.commit ?? 'unknown'}, precision ${snapshot.extraction.replay.weightedPrecision}, recall ${snapshot.extraction.replay.weightedRecall})`);
