import { generateText, Output, type LanguageModel } from 'ai';
import type { StructuredModel, StructuredRequest } from '../ports/model.ts';

/**
 * The model port on top of the Vercel AI SDK. Works with any provider the SDK supports.
 * `recordContent` must be false wherever real data flows: traces then carry timings and
 * token counts, never prompts or outputs.
 */
export function aiSdkModel(model: LanguageModel, options: { recordContent: boolean }): StructuredModel {
  return {
    async generate<T>(request: StructuredRequest<T>) {
      const result = await generateText({
        model,
        instructions: request.system,
        prompt: request.prompt,
        output: Output.object({ schema: request.schema }),
        temperature: 0,
        telemetry: {
          functionId: request.functionId,
          recordInputs: options.recordContent,
          recordOutputs: options.recordContent,
        },
      });
      return {
        object: result.output as T,
        model: result.response.modelId,
        usage: { inputTokens: result.usage.inputTokens ?? 0, outputTokens: result.usage.outputTokens ?? 0 },
      };
    },
  };
}
