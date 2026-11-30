import { readdir, readFile } from 'node:fs/promises';
import { z } from 'zod';
import { factTypes } from '../extraction/candidate.ts';
import type { ExpectedFact } from './extraction-score.ts';

const note = {
  id: z.string(),
  synthetic: z.literal(true),
  kind: z.enum(['call_transcript', 'call_recap']),
  date: z.string(),
  placeId: z.string().startsWith('ChIJ-synthetic-'),
  speakers: z.record(z.string(), z.enum(['us', 'prospect'])),
  turns: z.array(z.object({ speaker: z.string(), text: z.string() })).min(1),
};

const caseFile = z.object({
  ...note,
  expected: z.array(
    z.object({
      type: z.enum(factTypes),
      attribute: z.string().optional(),
      segment: z.union([z.number().int(), z.array(z.number().int()).min(1), z.literal('any')]),
      evidence: z.union([z.string(), z.array(z.string()).min(1)]),
      amount: z.number().optional(),
      dueDate: z.string().nullable().optional(),
      stage: z.string().optional(),
      name: z.string().optional(),
    }),
  ),
});

export interface ExtractionCase {
  id: string;
  kind: 'call_transcript' | 'call_recap';
  placeId: string;
  /** The call note as it would be dropped into the system. */
  raw: string;
  turns: { speaker: string; text: string }[];
  expected: ExpectedFact[];
}

export const extractionCasesDir = new URL('../../evals/extraction/cases/', import.meta.url);

export async function loadExtractionCases(dir: URL = extractionCasesDir): Promise<ExtractionCase[]> {
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json')).sort();
  return Promise.all(
    files.map(async (file) => {
      const c = caseFile.parse(JSON.parse(await readFile(new URL(file, dir), 'utf8')));
      return { id: c.id, kind: c.kind, placeId: c.placeId, raw: rawNote(c), turns: c.turns, expected: c.expected as ExpectedFact[] };
    }),
  );
}

function rawNote(c: { date: string; placeId: string; speakers: Record<string, string>; turns: { speaker: string; text: string }[] }): string {
  const speakers = Object.entries(c.speakers).map(([label, role]) => `${label}=${role}`).join(', ');
  return [`date: ${c.date}`, `account: ${c.placeId}`, `speakers: ${speakers}`, '---', ...c.turns.map((t) => `${t.speaker}: ${t.text}`), ''].join('\n');
}

const knownErrorFile = z.object({
  ...note,
  /** open: the model still makes the error. fixed: it no longer does, and must not start again. */
  status: z.enum(['open', 'fixed']),
  /** One line, as shown on the Evals screen. */
  title: z.string(),
  /** The ticket that tracks it. */
  issue: z.string(),
  found: z.string(),
  unexpected: z.array(
    z.object({ type: z.enum(factTypes), attribute: z.string().optional(), segment: z.number().int(), evidence: z.string(), why: z.string() }),
  ).min(1),
});

/** A wrong fact the model was seen to extract, kept apart from the scored cases so their numbers stay comparable. */
export interface KnownExtractionError {
  id: string;
  status: 'open' | 'fixed';
  title: string;
  issue: string;
  kind: 'call_transcript' | 'call_recap';
  placeId: string;
  raw: string;
  turns: { speaker: string; text: string }[];
  /** Facts that must not be extracted. Same matching as an expected fact. */
  unexpected: (ExpectedFact & { why: string })[];
}

export const knownErrorsDir = new URL('../../evals/extraction/known-errors/', import.meta.url);

export async function loadKnownExtractionErrors(dir: URL = knownErrorsDir): Promise<KnownExtractionError[]> {
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json')).sort();
  return Promise.all(
    files.map(async (file) => {
      const c = knownErrorFile.parse(JSON.parse(await readFile(new URL(file, dir), 'utf8')));
      return { id: c.id, status: c.status, title: c.title, issue: c.issue, kind: c.kind, placeId: c.placeId, raw: rawNote(c), turns: c.turns, unexpected: c.unexpected as KnownExtractionError['unexpected'] };
    }),
  );
}
