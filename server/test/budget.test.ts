import { expect, test } from 'vitest';
import { z } from 'zod';
import { budgetedModel, TokenBudgetExhausted } from '../src/evals/budget.ts';
import type { StructuredModel } from '../src/ports/model.ts';

const request = { functionId: 'f', system: 's', prompt: 'p', schema: z.object({}) };

/** A model that uses 3,000 tokens per call, and a clock that only moves when we sleep. */
function setup(budget: { tokensPerMinute: number; tokensPerRun: number }) {
  let now = 0;
  const slept: number[] = [];
  let calls = 0;
  const model: StructuredModel = {
    async generate<T>() {
      calls += 1;
      return { object: {} as T, model: 'm', usage: { inputTokens: 2500, outputTokens: 500 } };
    },
  };
  const time = {
    now: () => now,
    sleep: async (ms: number) => {
      slept.push(ms);
      now += ms;
    },
  };
  return { model: budgetedModel(model, budget, time), slept, calls: () => calls };
}

test('calls wait so that a rolling minute stays under the per-minute limit', async () => {
  const { model, slept } = setup({ tokensPerMinute: 8000, tokensPerRun: 1_000_000 });
  for (let i = 0; i < 5; i++) await model.generate(request);
  // Two calls of 3,000 fit in a minute; the third would make 9,000, so it waits for the window to move.
  expect(slept.length).toBeGreaterThan(0);
  expect(slept.every((ms) => ms > 0 && ms <= 60_000)).toBe(true);
  expect(model.tokensUsed()).toBe(15_000);
});

test('the run stops before its budget is exceeded, without calling the model', async () => {
  const { model, calls } = setup({ tokensPerMinute: 1_000_000, tokensPerRun: 10_000 });
  await model.generate(request);
  await model.generate(request);
  await model.generate(request);
  await expect(model.generate(request)).rejects.toThrow(TokenBudgetExhausted);
  expect(calls()).toBe(3);
  expect(model.tokensUsed()).toBe(9000);
});
