import type { z } from 'zod';

export interface StructuredRequest<T> {
  /** Stable name of the call site, used in traces and to key recorded responses. */
  functionId: string;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
}

export interface StructuredResponse<T> {
  object: T;
  model: string;
  usage: { inputTokens: number; outputTokens: number };
}

/** Port to a language model that returns an object validated against a schema. Never free text. */
export interface StructuredModel {
  generate<T>(request: StructuredRequest<T>): Promise<StructuredResponse<T>>;
}

/**
 * A model that answers from a script, for tests. `respond` receives the request so a test
 * can assert on what the workflow sent, and its return value is validated like a real answer.
 */
export function scriptedModel(respond: (request: StructuredRequest<unknown>) => unknown) {
  const requests: StructuredRequest<unknown>[] = [];
  const model: StructuredModel = {
    async generate<T>(request: StructuredRequest<T>) {
      requests.push(request as StructuredRequest<unknown>);
      return {
        object: request.schema.parse(respond(request as StructuredRequest<unknown>)),
        model: 'scripted',
        usage: { inputTokens: 0, outputTokens: 0 },
      };
    },
  };
  return Object.assign(model, { requests });
}
