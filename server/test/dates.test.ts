import { describe, expect, test } from 'vitest';
import { resolveRelativeDate } from '../src/extraction/dates.ts';

// Tuesday 3 November 2026: the date of the call, not the date the test runs.
const callDate = '2026-11-03';

describe('French relative dates are resolved against the date of the source', () => {
  test.each([
    ['demain', '2026-11-04'],
    ['mardi prochain', '2026-11-10'],
    ['dans deux semaines', '2026-11-17'],
    ['le 15 décembre', '2026-12-15'],
    ['vendredi dernier', '2026-10-30'],
    ['il y a 3 jours', '2026-10-31'],
  ])('chrono-node alone handles "%s"', (text, expected) => {
    expect(resolveRelativeDate(text, callDate)).toBe(expected);
  });

  // Expressions chrono-node 2.10 gets wrong or misses in French. Each was observed failing.
  test.each([
    ['après-demain', '2026-11-05'],
    ['dans quinze jours', '2026-11-18'],
    ['sous quinzaine', '2026-11-18'],
    ["d'ici deux semaines", '2026-11-17'],
    ['jeudi en huit', '2026-11-12'],
    ['lundi en quinze', '2026-11-23'],
    ['on se rappelle après-demain matin', '2026-11-05'],
  ])('the pre-normaliser fixes "%s"', (text, expected) => {
    expect(resolveRelativeDate(text, callDate)).toBe(expected);
  });

  test('"jeudi en huit" said on a Thursday is the following Thursday, not two weeks later', () => {
    expect(resolveRelativeDate('jeudi en huit', '2026-11-12')).toBe('2026-11-19');
  });

  test('a bare weekday about something still to happen is never today or in the past', () => {
    // Said on Tuesday 3 November: "mardi" is the following Tuesday, "jeudi" is this week's.
    expect(resolveRelativeDate('mardi', callDate, { future: true })).toBe('2026-11-10');
    expect(resolveRelativeDate('jeudi', callDate, { future: true })).toBe('2026-11-05');
    expect(resolveRelativeDate('vendredi à 15 heures', '2026-11-17', { future: true })).toBe('2026-11-20');
    // Explicit expressions keep their meaning.
    expect(resolveRelativeDate('vendredi dernier', callDate, { future: true })).toBe('2026-10-30');
  });

  test('an expression that cannot be resolved gives null, never a guess', () => {
    expect(resolveRelativeDate('quand ce sera plus calme', callDate)).toBeNull();
    expect(resolveRelativeDate('', callDate)).toBeNull();
  });
});
