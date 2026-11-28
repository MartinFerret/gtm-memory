import { execFileSync } from 'node:child_process';
import { expect, test } from 'vitest';

const tracked = execFileSync('git', ['ls-files'], { cwd: new URL('../..', import.meta.url) })
  .toString()
  .split('\n')
  .filter(Boolean);

test('no env file is tracked, except the example', () => {
  const envFiles = tracked.filter((f) => /(^|\/)\.env(\..*)?$/.test(f) && !f.endsWith('.env.example'));
  expect(envFiles).toEqual([]);
});

test('the real-data directory is never tracked', () => {
  expect(tracked.filter((f) => f.startsWith('data/'))).toEqual([]);
});
