import { readdir, readFile } from 'node:fs/promises';
import { z } from 'zod';
import { factTypes } from '../extraction/candidate.ts';
import type { ExpectedFact } from './extraction-score.ts';

const caseFile = z.object({
  id: z.string(),
  synthetic: z.literal(true),
  kind: z.enum(['call_transcript', 'call_recap']),
  date: z.string(),
  placeId: z.string().startsWith('ChIJ-synthetic-'),
  speakers: z.record(z.string(), z.enum(['us', 'prospect'])),
  turns: z.array(z.object({ speaker: z.string(), text: z.string() })).min(1),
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
      const speakers = Object.entries(c.speakers).map(([label, role]) => `${label}=${role}`).join(', ');
      const raw = [`date: ${c.date}`, `account: ${c.placeId}`, `speakers: ${speakers}`, '---', ...c.turns.map((t) => `${t.speaker}: ${t.text}`), ''].join('\n');
      return { id: c.id, kind: c.kind, placeId: c.placeId, raw, turns: c.turns, expected: c.expected as ExpectedFact[] };
    }),
  );
}
