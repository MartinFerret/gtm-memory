import { defineConfig } from 'vitest/config';

// Contract tests call the real services. Run on demand and weekly, never on every push.
export default defineConfig({
  test: { include: ['test/contract/**/*.contract.ts'], testTimeout: 120_000, hookTimeout: 120_000, fileParallelism: false },
});
