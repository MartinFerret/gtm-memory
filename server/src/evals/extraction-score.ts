import type { Candidate, FactType } from '../extraction/candidate.ts';

/** A fact an annotator expects extraction to find in a case. */
export interface ExpectedFact {
  type: FactType;
  /** For icp_attribute: which one. Omitted otherwise. */
  attribute?: string;
  /** The segment that states the fact, alternatives when it is said twice, or 'any' for a judgement over the whole conversation. */
  segment: number | number[] | 'any';
  /** Words of the segment that prove the fact, or alternatives. A predicted quote must contain one, or be contained in one. */
  evidence: string | string[];
  /** Type-specific value that must be right: an amount, a due date, a stage, a name. */
  amount?: number;
  dueDate?: string | null;
  stage?: string;
  name?: string;
}

/**
 * What an error on each fact type costs the business, relative to the others.
 * A wrong decision maker or a missed next step leads to a wrong action on a prospect;
 * a missed sector only makes a segment less precise.
 */
export const errorWeights: Record<FactType, number> = {
  decision_maker: 3,
  next_step: 3,
  budget: 2,
  status: 2,
  objection: 2,
  buying_reason: 1,
  icp_attribute: 1,
};

export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Does this predicted candidate state the expected fact? */
export function matches(predicted: Candidate, expected: ExpectedFact): boolean {
  if (predicted.type !== expected.type) return false;
  if (expected.segment !== 'any' && ![expected.segment].flat().includes(predicted.segmentOrdinal)) return false;
  if (expected.attribute !== undefined && predicted.attribute !== expected.attribute) return false;

  if (expected.segment !== 'any') {
    const quote = fold(predicted.quote);
    const alternatives = [expected.evidence].flat().map(fold);
    if (!alternatives.some((evidence) => quote.includes(evidence) || evidence.includes(quote))) return false;
  }

  const value = predicted.value as Record<string, unknown>;
  if (expected.amount !== undefined && value.amount !== expected.amount) return false;
  if (expected.dueDate !== undefined && value.dueDate !== expected.dueDate) return false;
  if (expected.stage !== undefined && value.stage !== expected.stage) return false;
  if (expected.name !== undefined && !fold(String(value.name ?? '')).includes(fold(expected.name))) return false;
  return true;
}

export interface TypeScore {
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  /** null when nothing was predicted (precision) or nothing was expected (recall). */
  precision: number | null;
  recall: number | null;
}

export interface ExtractionScore {
  byType: Partial<Record<FactType, TypeScore>>;
  /** Precision and recall with each fact weighted by the cost of an error on its type. */
  weightedPrecision: number | null;
  weightedRecall: number | null;
  cases: number;
}

const ratio = (a: number, b: number) => (b === 0 ? null : a / b);

/** Scores predictions against annotations. Each expected fact can be matched by one prediction only. */
export function scoreExtraction(cases: { predicted: Candidate[]; expected: ExpectedFact[] }[]): ExtractionScore {
  const counts = new Map<FactType, { tp: number; fp: number; fn: number }>();
  const bump = (type: FactType, field: 'tp' | 'fp' | 'fn') => {
    const entry = counts.get(type) ?? { tp: 0, fp: 0, fn: 0 };
    entry[field] += 1;
    counts.set(type, entry);
  };

  for (const { predicted, expected } of cases) {
    const remaining = [...expected];
    for (const candidate of predicted) {
      const index = remaining.findIndex((e) => matches(candidate, e));
      if (index === -1) bump(candidate.type, 'fp');
      else {
        bump(candidate.type, 'tp');
        remaining.splice(index, 1);
      }
    }
    for (const missed of remaining) bump(missed.type, 'fn');
  }

  const byType: ExtractionScore['byType'] = {};
  let tp = 0;
  let fp = 0;
  let fn = 0;
  for (const [type, c] of counts) {
    byType[type] = {
      truePositives: c.tp,
      falsePositives: c.fp,
      falseNegatives: c.fn,
      precision: ratio(c.tp, c.tp + c.fp),
      recall: ratio(c.tp, c.tp + c.fn),
    };
    const weight = errorWeights[type];
    tp += weight * c.tp;
    fp += weight * c.fp;
    fn += weight * c.fn;
  }
  return { byType, weightedPrecision: ratio(tp, tp + fp), weightedRecall: ratio(tp, tp + fn), cases: cases.length };
}
