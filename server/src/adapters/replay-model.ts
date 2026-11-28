import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { StructuredModel, StructuredRequest, StructuredResponse } from '../ports/model.ts';

/** A recording is tied to everything that shapes the answer: call site, instructions, prompt, schema. */
export function recordingKey(request: StructuredRequest<unknown>): string {
  return createHash('sha256')
    .update(JSON.stringify([request.functionId, request.system, request.prompt, z.toJSONSchema(request.schema)]))
    .digest('hex')
    .slice(0, 32);
}

export class MissingRecordingError extends Error {
  override name = 'MissingRecordingError';
}

/**
 * Answers from recorded model responses. Deterministic and free, so it can run on every push.
 * It catches regressions in our code, not in the model: a changed prompt or schema changes the
 * key, and the missing recording fails loudly instead of silently reusing a stale answer.
 */
export function replayModel(dir: string): StructuredModel {
  return {
    async generate<T>(request: StructuredRequest<T>): Promise<StructuredResponse<T>> {
      const key = recordingKey(request as StructuredRequest<unknown>);
      let file: string;
      try {
        file = await readFile(join(dir, `${key}.json`), 'utf8');
      } catch {
        throw new MissingRecordingError(
          `No recorded response for "${request.functionId}" (key ${key}) in ${dir}. ` +
            'The prompt, instructions or schema changed, or this case was never recorded. Record it with a live run.',
        );
      }
      const recorded = JSON.parse(file) as { object: unknown; model: string; usage: StructuredResponse<T>['usage'] };
      return { object: request.schema.parse(recorded.object), model: recorded.model, usage: recorded.usage };
    },
  };
}

/** Wraps a live model and saves each response so it can be replayed. Only for synthetic data. */
export function recordingModel(live: StructuredModel, dir: string): StructuredModel {
  return {
    async generate<T>(request: StructuredRequest<T>) {
      const response = await live.generate(request);
      await mkdir(dir, { recursive: true });
      const key = recordingKey(request as StructuredRequest<unknown>);
      const recording = { functionId: request.functionId, model: response.model, usage: response.usage, object: response.object };
      await writeFile(join(dir, `${key}.json`), `${JSON.stringify(recording, null, 2)}\n`);
      return response;
    },
  };
}
