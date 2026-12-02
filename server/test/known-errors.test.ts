import { expect, test } from 'vitest';
import { settleKnownErrors, type KnownErrorRow } from '../src/evals/known-errors.ts';

const row = (over: Partial<KnownErrorRow> = {}): KnownErrorRow => ({
  id: 'k01',
  declared: 'open',
  observed: 'open',
  issue: 'https://example.test/issues/2',
  ...over,
});

test('nothing is reported when every known error is in the state its file declares', () => {
  const reported: string[] = [];
  expect(settleKnownErrors('replay', [row(), row({ id: 'k02', declared: 'fixed', observed: 'fixed' })], (line) => reported.push(line))).toEqual([]);
  expect(settleKnownErrors('record', [row()], (line) => reported.push(line))).toEqual([]);
  expect(reported).toEqual([]);
});

test('a replay fails when a known error changed state: the recordings are fixed, so only our code or the case file moved', () => {
  expect(() => settleKnownErrors('replay', [row({ observed: 'fixed' })], () => {})).toThrow(
    'k01: declared open, observed fixed. Update the case and https://example.test/issues/2.',
  );
});

test('a live run reports the change and does not fail: one answer of the model is not a verdict', () => {
  const reported: string[] = [];
  const changes = settleKnownErrors('record', [row({ observed: 'fixed' }), row({ id: 'k02' })], (line) => reported.push(line));
  expect(changes.map((c) => c.id)).toEqual(['k01']);
  expect(reported).toEqual([
    'k01: declared open, observed fixed in this live run. Not a failure: check it on other runs, then update the case and https://example.test/issues/2.',
  ]);
});

test('a live run reports a fixed error that came back, the same way', () => {
  const reported: string[] = [];
  settleKnownErrors('record', [row({ declared: 'fixed', observed: 'open' })], (line) => reported.push(line));
  expect(reported[0]).toContain('k01: declared fixed, observed open in this live run.');
});
