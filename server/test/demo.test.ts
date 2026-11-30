import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { replayModel } from '../src/adapters/replay-model.ts';
import { demoFixtures, seedDemo, simulateWeek } from '../src/demo/seed.ts';
import { EnvironmentMismatchError } from '../src/environment.ts';
import { getScoreboard } from '../src/measurement/scoreboard.ts';
import { fixedClock, systemClock } from '../src/ports/clock.ts';
import { fakeCrm } from '../src/ports/crm.ts';
import { createTestDb, type TestDb } from './helpers/test-db.ts';

let db: TestDb;
let dataDir: string;
beforeAll(async () => {
  db = await createTestDb();
  dataDir = await mkdtemp(join(tmpdir(), 'gtm-demo-'));
});
afterAll(async () => {
  await db.dispose();
  await rm(dataDir, { recursive: true, force: true });
});

// The demo runs on the model's real answers, recorded once: no key, no network.
// It is played months after the recording: the replay must not depend on the day it runs.
const clock = fixedClock('2027-03-01T09:00:00Z');
const deps = () => ({
  db: db.pool, crm: fakeCrm(), clock, environment: 'demo' as const, dataDir,
  model: replayModel(new URL('recordings/', demoFixtures).pathname),
});

test('the demo plays the loop up to a proposal that waits for a human, with proof', async () => {
  const seeded = await seedDemo(deps());
  expect(seeded.accounts).toBe(8);

  const waiting = await db.pool.query(
    `select a.display_name, p.action_type, p.status,
            (select count(*)::int from proposal_citation c join fact f on f.id = c.fact_id where c.proposal_id = p.id and f.quote is not null) as quoted
     from proposal p join account a on a.id = p.account_id where a.display_name like 'Boulangerie Durand%' order by p.action_type`,
  );
  expect(waiting.rows.map((r) => [r.action_type, r.status])).toEqual([['create_company', 'pending'], ['create_deal', 'pending']]);
  // The deal is backed by words the prospect actually said.
  expect(waiting.rows[1].quoted).toBeGreaterThan(0);
  // Nothing was proposed for any holdout account.
  expect((await db.pool.query(`select count(*)::int as n from proposal p join account a on a.id = p.account_id where a.arm = 'holdout'`)).rows[0].n).toBe(0);
});

test('running the demo again creates nothing new', async () => {
  const before = await seedDemo(deps());
  expect(await seedDemo(deps())).toEqual(before);
});

test('simulating a week measures both arms and marks everything as simulated', async () => {
  const { measured } = await simulateWeek(deps());
  expect(measured).toBe(8);
  const board = await getScoreboard(db.pool);
  expect(board[0]!.treatment.accounts).toBeGreaterThan(0);
  expect(board[0]!.holdout.accounts).toBeGreaterThan(0);
  expect(board[0]!.reading).toContain('Sample too small to conclude');
  expect(board[0]!.reading).toContain('simulated');
});

test('none of it runs outside the demo environment', async () => {
  await expect(seedDemo({ ...deps(), environment: 'real' })).rejects.toThrow(EnvironmentMismatchError);
  await expect(simulateWeek({ ...deps(), environment: 'real' })).rejects.toThrow(EnvironmentMismatchError);
});
