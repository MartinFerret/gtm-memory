import { groq } from '@ai-sdk/groq';
import type { StructuredModel } from '../ports/model.ts';
import { aiSdkModel } from './ai-sdk-model.ts';

export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-20b';

/**
 * The Groq model used with synthetic data. gpt-oss is a reasoning model: left at its default
 * effort it spent up to 1,500 tokens thinking about a ten-line call and sometimes returned
 * nothing, which Groq reports as a schema failure. Extraction needs reading, not deliberation.
 */
export function groqModel(options: { recordContent: boolean; model?: string }): StructuredModel {
  return aiSdkModel(groq(options.model ?? process.env.GROQ_MODEL ?? DEFAULT_GROQ_MODEL), {
    recordContent: options.recordContent,
    maxOutputTokens: 3000,
    providerOptions: { groq: { reasoningEffort: 'low' } },
  });
}
