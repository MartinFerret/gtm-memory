import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { replayModel } from '../src/adapters/replay-model.ts';
import { createApp } from '../src/app.ts';
import { demoFixtures, seedDemo } from '../src/demo/seed.ts';
import type { AccountDetail, AccountSummary } from '../src/memory/account-view.ts';
import { fixedClock } from '../src/ports/clock.ts';
import { fakeCrm } from '../src/ports/crm.ts';
import { createTestDb, type TestDb } from './helpers/test-db.ts';

// The accounts API is tested on the demo scenario itself: synthetic leads, two recorded calls.
let db: TestDb;
let dataDir: string;
let app: ReturnType<typeof createApp>;
const clock = fixedClock('2026-12-01T09:00:00Z');

beforeAll(async () => {
  db = await createTestDb();
  dataDir = await mkdtemp(join(tmpdir(), 'gtm-accounts-'));
  const crm = fakeCrm();
  await seedDemo({ db: db.pool, crm, clock, environment: 'demo', dataDir, model: replayModel(new URL('recordings/', demoFixtures).pathname) });
  app = createApp({ db: db.pool, environment: 'demo', crm, crmMode: 'simulated', clock });
});
afterAll(async () => {
  await db.dispose();
  await rm(dataDir, { recursive: true, force: true });
});

const get = async <T>(path: string) => (await (await app.request(path)).json()) as T;
const list = () => get<AccountSummary[]>('/api/accounts');
type Shown = Extract<AccountDetail, { hidden: false }>;

test('accounts are listed by latest activity, with what a treated account holds', async () => {
  const accounts = await list();
  expect(accounts).toHaveLength(8);
  expect(accounts.map((a) => a.lastActivity)).toEqual([...accounts.map((a) => a.lastActivity)].sort().reverse());

  const durand = accounts.find((a) => a.name.startsWith('Boulangerie Durand'))!;
  expect(durand).toMatchObject({ synthetic: true, arm: 'treatment', pendingProposals: 2, lastSource: { kind: 'lead_record', date: '2026-11-28' } });
  expect(durand.factCount).toBeGreaterThan(10);
});

test('a holdout account is listed by name and arm only: no count, no source, nothing of its memory', async () => {
  const holdouts = (await list()).filter((a) => a.arm === 'holdout');
  expect(holdouts.length).toBeGreaterThan(0);
  for (const account of holdouts) {
    expect(account).toMatchObject({ factCount: null, lastSource: null, pendingProposals: null });
    // The memory exists in the database: it is the API that withholds it.
    expect((await db.pool.query('select count(*)::int as n from fact where account_id = $1', [account.id])).rows[0].n).toBeGreaterThan(0);
  }
});

test('the page of a holdout account returns no fact and no proposal, whatever is asked', async () => {
  const holdout = (await list()).find((a) => a.arm === 'holdout')!;
  const detail = await get<Record<string, unknown>>(`/api/accounts/${holdout.id}`);
  expect(detail).toEqual({ id: holdout.id, name: holdout.name, synthetic: true, arm: 'holdout', hidden: true });

  // Even if a proposal existed for a holdout account, no route would serve it.
  const treated = (await list()).find((a) => a.arm === 'treatment' && (a.pendingProposals ?? 0) > 0)!;
  const before = (await get<{ accountName: string }[]>('/api/proposals')).filter((p) => p.accountName === treated.name).length;
  expect(before).toBeGreaterThan(0);
  await db.pool.query(`update account set arm = 'holdout' where id = $1`, [treated.id]);
  try {
    for (const path of ['/api/proposals', '/api/proposals?status=pending', '/api/proposals?status=failed']) {
      expect((await get<{ accountName: string }[]>(path)).filter((p) => p.accountName === treated.name)).toEqual([]);
    }
    expect(await get(`/api/accounts/${treated.id}`)).toEqual({ id: treated.id, name: treated.name, synthetic: true, arm: 'holdout', hidden: true });
    expect((await list()).find((a) => a.id === treated.id)).toMatchObject({ factCount: null, pendingProposals: null, lastSource: null });
  } finally {
    await db.pool.query(`update account set arm = 'treatment' where id = $1`, [treated.id]);
  }
});

test("a treated account's memory is a timeline of sources, newest first, each with the facts it stated", async () => {
  const durand = (await list()).find((a) => a.name.startsWith('Boulangerie Durand'))!;
  const detail = await get<Shown>(`/api/accounts/${durand.id}`);
  expect(detail).toMatchObject({ arm: 'treatment', hidden: false, pendingProposals: 2 });
  expect(detail.sources.map((s) => [s.kind, s.date])).toEqual([
    ['lead_record', '2026-11-28'],
    ['call_transcript', '2026-11-17'],
    ['call_transcript', '2026-11-03'],
  ]);
  const quoted = detail.sources[2]!.facts.find((f) => f.type === 'decision_maker')!;
  expect(quoted).toMatchObject({ speaker: 'Mme Durand', authority: 'model_extraction', endedAt: null, replacedBy: null });
  expect(quoted.context).toContain(quoted.quote);
});

test('a fact that stopped being true stays on the timeline with the day it ended and the fact that replaced it', async () => {
  const durand = (await list()).find((a) => a.name.startsWith('Boulangerie Durand'))!;
  const detail = await get<Shown>(`/api/accounts/${durand.id}`);
  const budgets = detail.sources.flatMap((s) => s.facts.filter((f) => f.type === 'budget').map((f) => ({ ...f, sourceDate: s.date })));
  expect(budgets).toHaveLength(2);

  const [later, earlier] = budgets;
  expect(earlier).toMatchObject({
    sourceDate: '2026-11-03', quote: 'Pas plus de 1500 euros', endedAt: '2026-11-17',
    replacedBy: { factId: later!.id, quote: '2000 euros', sourceKind: 'call_transcript', sourceDate: '2026-11-17' },
  });
  expect(later).toMatchObject({ sourceDate: '2026-11-17', endedAt: null, replacedBy: null, value: { amount: 2000 } });
  expect(later!.replaces).toEqual([{ factId: earlier!.id, statement: 'Pas plus de 1500 euros', quote: 'Pas plus de 1500 euros', sourceKind: 'call_transcript', sourceDate: '2026-11-03' }]);
});

test('the recorded model answer is shown as it is: both next steps are still current (known error K1)', async () => {
  const durand = (await list()).find((a) => a.name.startsWith('Boulangerie Durand'))!;
  const steps = (await get<Shown>(`/api/accounts/${durand.id}`)).sources.flatMap((s) => s.facts).filter((f) => f.type === 'next_step');
  expect(steps.map((f) => [f.quote, f.endedAt])).toEqual([
    ['Envoyez-moi le devis vendredi', null],
    ['Je vous rappelle mardi prochain avec une proposition', null],
  ]);
});

test('a fact says how many waiting proposals cite it', async () => {
  const durand = (await list()).find((a) => a.name.startsWith('Boulangerie Durand'))!;
  const facts = (await get<Shown>(`/api/accounts/${durand.id}`)).sources.flatMap((s) => s.facts);
  expect(facts.find((f) => f.attribute === 'sector')!.citedInPending).toBe(2);
  expect(facts.find((f) => f.type === 'budget' && f.endedAt === null)!.citedInPending).toBe(1);
  expect(facts.find((f) => f.attribute === 'company_size')!.citedInPending).toBe(0);
});

test('an unknown account is a 404, and so is an identifier that is not one', async () => {
  expect((await app.request('/api/accounts/00000000-0000-0000-0000-000000000000')).status).toBe(404);
  expect((await app.request('/api/accounts/not-an-id')).status).toBe(404);
});
