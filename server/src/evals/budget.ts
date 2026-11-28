import type { StructuredModel, StructuredRequest } from '../ports/model.ts';

export class TokenBudgetExhausted extends Error {
  override name = 'TokenBudgetExhausted';
}

export interface TokenBudget {
  /** Provider limit per minute. Calls wait so the rolling minute stays under it. */
  tokensPerMinute: number;
  /** Stop before the provider's daily cap: once this many tokens are used, no further call is made. */
  tokensPerRun: number;
}

/**
 * Keeps a live eval run inside a free-tier quota. Waits when the last minute is full, and
 * refuses to start a call once the run's budget is spent, so the provider's daily cap is
 * never the thing that stops us.
 */
export function budgetedModel(
  model: StructuredModel,
  budget: TokenBudget,
  time: { now(): number; sleep(ms: number): Promise<void> } = {
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  },
) {
  const recent: { at: number; tokens: number }[] = [];
  let used = 0;
  let largest = 0;

  const estimate = (request: StructuredRequest<unknown>) =>
    // Before any call: about 3 characters per token, plus room for the answer.
    largest || Math.ceil((request.system.length + request.prompt.length) / 3) + 1500;

  const wrapped: StructuredModel = {
    async generate<T>(request: StructuredRequest<T>) {
      const next = estimate(request as StructuredRequest<unknown>);
      if (used + next > budget.tokensPerRun) {
        throw new TokenBudgetExhausted(
          `Token budget for this run reached (${used} of ${budget.tokensPerRun} used). Run the remaining cases tomorrow.`,
        );
      }
      for (;;) {
        const windowStart = time.now() - 60_000;
        while (recent[0] && recent[0].at <= windowStart) recent.shift();
        const inWindow = recent.reduce((sum, r) => sum + r.tokens, 0);
        if (inWindow + next <= budget.tokensPerMinute || recent.length === 0) break;
        await time.sleep(recent[0]!.at - windowStart);
      }
      const response = await model.generate(request);
      const tokens = response.usage.inputTokens + response.usage.outputTokens;
      recent.push({ at: time.now(), tokens });
      used += tokens;
      largest = Math.max(largest, tokens);
      return response;
    },
  };
  return { ...wrapped, tokensUsed: () => used };
}
