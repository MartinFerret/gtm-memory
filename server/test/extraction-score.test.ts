import { describe, expect, test } from 'vitest';
import type { Candidate } from '../src/extraction/candidate.ts';
import { scoreExtraction, type ExpectedFact } from '../src/evals/extraction-score.ts';

const candidate = (overrides: Partial<Candidate>): Candidate => ({
  type: 'objection',
  attribute: 'objection',
  value: { text: '' },
  valueText: '',
  segmentOrdinal: 1,
  quote: 'trop cher pour nous',
  quoteStart: 0,
  quoteEnd: 0,
  speakerRole: 'prospect',
  speakerLabel: null,
  confidence: 1,
  ...overrides,
});

const budget = (amount: number) =>
  candidate({ type: 'budget', attribute: 'budget', quote: `${amount} euros`, value: { amount, currency: 'EUR', text: '' } });
const expectedBudget: ExpectedFact = { type: 'budget', segment: 1, evidence: '1500 euros', amount: 1500 };

describe('extraction scoring', () => {
  test('a found fact is a true positive, whatever the wording of the statement', () => {
    const score = scoreExtraction([{ predicted: [budget(1500)], expected: [expectedBudget] }]);
    expect(score.byType.budget).toMatchObject({ truePositives: 1, precision: 1, recall: 1 });
  });

  test('a wrong amount is both an invented fact and a missed one', () => {
    const score = scoreExtraction([{ predicted: [budget(2000)], expected: [expectedBudget] }]);
    expect(score.byType.budget).toMatchObject({ falsePositives: 1, falseNegatives: 1, precision: 0, recall: 0 });
  });

  test('the same fact predicted twice counts once', () => {
    const score = scoreExtraction([{ predicted: [budget(1500), budget(1500)], expected: [expectedBudget] }]);
    expect(score.byType.budget).toMatchObject({ truePositives: 1, falsePositives: 1 });
  });

  test('a quote from the wrong segment does not count', () => {
    const score = scoreExtraction([{ predicted: [{ ...budget(1500), segmentOrdinal: 4 }], expected: [expectedBudget] }]);
    expect(score.byType.budget).toMatchObject({ truePositives: 0 });
  });

  test('quotes are compared without accents or case, and either may contain the other', () => {
    const score = scoreExtraction([
      {
        predicted: [candidate({ quote: "C'est TROP CHER pour nous, désolée" })],
        expected: [{ type: 'objection', segment: 1, evidence: 'trop cher' }],
      },
    ]);
    expect(score.byType.objection).toMatchObject({ truePositives: 1 });
  });

  test('a missed decision maker weighs three times a missed sector', () => {
    const score = scoreExtraction([
      {
        predicted: [candidate({ type: 'icp_attribute', attribute: 'sector', quote: 'boulangerie' })],
        expected: [
          { type: 'icp_attribute', attribute: 'sector', segment: 1, evidence: 'boulangerie' },
          { type: 'decision_maker', segment: 1, evidence: 'mon mari', name: 'Durand' },
        ],
      },
    ]);
    // Weighted recall: 1 found (weight 1) out of 1 + 3.
    expect(score.weightedRecall).toBe(0.25);
    expect(score.weightedPrecision).toBe(1);
  });

  test('a case where nothing is expected and nothing is predicted has no precision or recall to report', () => {
    const score = scoreExtraction([{ predicted: [], expected: [] }]);
    expect(score).toMatchObject({ weightedPrecision: null, weightedRecall: null, cases: 1 });
  });
});
