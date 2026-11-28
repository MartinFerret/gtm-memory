import { z } from 'zod';

export const factTypes = ['icp_attribute', 'objection', 'buying_reason', 'decision_maker', 'budget', 'next_step', 'status'] as const;
export type FactType = (typeof factTypes)[number];

export const icpAttributes = ['sector', 'company_size', 'has_website', 'location', 'current_tools', 'online_presence'] as const;
export const stages = ['not_interested', 'curious', 'evaluating', 'ready_to_buy', 'customer'] as const;

/**
 * What the model returns. Flat, every field present and nullable: this shape is accepted by
 * strict JSON-schema modes, which reject optional fields and many unions. The typed value of
 * each fact is built and checked by `toCandidate`, in code.
 */
export const modelOutput = z.object({
  facts: z.array(
    z.object({
      type: z.enum(factTypes),
      segment: z.number().int().describe('Number of the segment the quote comes from'),
      quote: z.string().describe('Exact words copied from that segment, unchanged'),
      statement: z.string().describe('The fact as one short sentence, in the language of the source'),
      attribute: z.enum(icpAttributes).nullable().describe('For icp_attribute only'),
      person_name: z.string().nullable().describe('For decision_maker only'),
      amount: z.number().nullable().describe('For budget only: the amount as a number'),
      currency: z.string().nullable().describe('For budget only: ISO code, e.g. EUR'),
      date_text: z.string().nullable().describe('For next_step only: the date expression exactly as said, e.g. "mardi prochain"'),
      stage: z.enum(stages).nullable().describe('For status only'),
      confidence: z.number().min(0).max(1),
    }),
  ),
});
export type ModelFact = z.infer<typeof modelOutput>['facts'][number];

export type FactValue =
  | { text: string }
  | { text: string; present: boolean }
  | { name: string; text: string }
  | { amount: number; currency: string; text: string }
  | { text: string; dueDate: string | null; dueText: string | null }
  | { stage: (typeof stages)[number]; text: string };

/** A fact proposed by extraction, proven by a quote, not yet in memory. */
export interface Candidate {
  type: FactType;
  /** Key inside the type. Two facts with the same type and attribute are about the same thing. */
  attribute: string;
  value: FactValue;
  valueText: string;
  segmentOrdinal: number;
  quote: string;
  quoteStart: number;
  quoteEnd: number;
  speakerRole: 'prospect' | 'us' | 'unknown';
  speakerLabel: string | null;
  confidence: number;
}

export type RejectionReason = 'unknown_segment' | 'quote_not_in_segment' | 'empty_quote' | 'missing_field';
export interface Rejection {
  reason: RejectionReason;
  detail: string;
  fact: ModelFact;
}
