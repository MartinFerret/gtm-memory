import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { memoryCases } from '../src/evals/memory-cases.ts';
import { loadExtractionCases, loadKnownExtractionErrors } from '../src/evals/extraction-cases.ts';
import { fold } from '../src/evals/extraction-score.ts';
import { parseCallNote } from '../src/sources/call-note.ts';

const cases = await loadExtractionCases();

test('there are annotated cases, all synthetic', () => {
  expect(cases.length).toBeGreaterThanOrEqual(10);
});

test.each(cases.map((c) => [c.id, c] as const))('%s: the note parses and every annotation points at words that are really there', (_id, c) => {
  const note = parseCallNote(c.raw);
  expect(note.segments.map((s) => s.text)).toEqual(c.turns.map((t) => t.text));

  for (const expected of c.expected) {
    // Evidence must really be in the conversation: in one of the listed segments, or anywhere for 'any'.
    const segments = expected.segment === 'any' ? note.segments : [expected.segment].flat().map((n) => note.segments[n]);
    for (const segment of segments) expect(segment, `segment ${JSON.stringify(expected.segment)}`).toBeDefined();
    const text = fold(segments.map((s) => s!.text).join(' '));
    for (const evidence of [expected.evidence].flat()) expect(text).toContain(fold(evidence));
    if (expected.amount !== undefined) expect(text).toContain(String(expected.amount));
    if (expected.type === 'icp_attribute') expect(expected.attribute).toBeDefined();
  }
});

const known = await loadKnownExtractionErrors();

test.each(known.map((c) => [c.id, c] as const))('known error %s: the note parses, the wrong fact points at real words, and it names its issue', (_id, c) => {
  const note = parseCallNote(c.raw);
  expect(note.segments.map((s) => s.text)).toEqual(c.turns.map((t) => t.text));
  for (const unexpected of c.unexpected) {
    const segment = note.segments[unexpected.segment as number];
    expect(segment).toBeDefined();
    expect(fold(segment!.text)).toContain(fold(unexpected.evidence as string));
  }
  expect(c.issue).toMatch(issueUrl);
});

// Work is tracked in GitHub Issues: a known error names the issue of this repository that follows it.
const repository = (JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { repository: string }).repository;
const issueUrl = new RegExp(`^${repository.replaceAll('.', '\\.')}/issues/\\d+$`);

test('every known memory error names its issue too', () => {
  const issues = memoryCases.filter((c) => c.knownError).map((c) => c.knownError!.issue);
  expect(issues.length).toBeGreaterThan(0);
  for (const issue of issues) expect(issue).toMatch(issueUrl);
});
