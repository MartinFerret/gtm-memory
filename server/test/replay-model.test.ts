import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { z } from 'zod';
import { MissingRecordingError, recordingModel, replayModel } from '../src/adapters/replay-model.ts';
import { scriptedModel } from '../src/ports/model.ts';

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'gtm-replay-'));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

const request = { functionId: 'f', system: 's', prompt: 'p', schema: z.object({ answer: z.number() }) };

test('a recorded response is replayed without calling the live model', async () => {
  const live = scriptedModel(() => ({ answer: 42 }));
  await recordingModel(live, dir).generate(request);

  const replayed = await replayModel(dir).generate(request);

  expect(replayed.object).toEqual({ answer: 42 });
  expect(live.requests).toHaveLength(1);
});

test('a changed prompt has no recording and fails loudly instead of reusing a stale answer', async () => {
  await expect(replayModel(dir).generate({ ...request, prompt: 'p, reworded' })).rejects.toThrow(MissingRecordingError);
});

test('a changed schema has no recording either', async () => {
  const widened = { ...request, schema: z.object({ answer: z.number(), unit: z.string() }) };
  await expect(replayModel(dir).generate(widened)).rejects.toThrow(/schema changed/);
});
