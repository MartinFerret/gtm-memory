import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['evals/**/*.eval.ts'],
    // A live run waits on the provider's per-minute limit.
    testTimeout: 60 * 60_000,
    hookTimeout: 60_000,
  },
});
