import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../src/app.ts';
import { createProposal } from '../src/decision/qualify-lead.ts';
import { fixedClock } from '../src/ports/clock.ts';
import { fakeCrm } from '../src/ports/crm.ts';
import { createTestDb, type TestDb } from './helpers/test-db.ts';

let db: TestDb;
let crm: ReturnType<typeof fakeCrm>;
let app: ReturnType<typeof createApp>;
let accountId: string;
let proposalId: string;
const clock = fixedClock('2026-11-04T09:00:00Z');
const fields = { name: 'Boulangerie synthétique', domain: null, phone: null, city: 'Testville' };

beforeAll(async () => {
  db = await createTestDb();
});
afterAll(() => db.dispose());
beforeEach(async () => {
  await db.pool.query('truncate account, source, approach, audit_log cascade');
  crm = fakeCrm();
  app = createApp({ db: db.pool, environment: 'demo', crm, crmMode: 'simulated', clock });
  accountId = (await db.pool.query(`insert into account (display_name, arm, synthetic) values ('Boulangerie synthétique', 'treatment', true) returning id`)).rows[0].id;
  const source = (
    await db.pool.query(
      `insert into source (kind, account_id, content_hash, occurred_at, synthetic) values ('call_transcript', $1, 'h', '2026-11-03T12:00:00Z', true) returning id`,
      [accountId],
    )
  ).rows[0].id;
  const segment = (
    await db.pool.query(
      `insert into source_segment (source_id, ordinal, speaker_role, speaker_label, text, start_char, end_char) values ($1, 0, 'prospect', 'Mme Durand', 'On n''a pas de site', 0, 18) returning id`,
      [source],
    )
  ).rows[0].id;
  const factId = (
    await db.pool.query(
      `insert into fact (account_id, type, attribute, value, value_text, authority, confidence, source_id, segment_id, quote, speaker_label, valid_from, recorded_at)
       values ($1, 'icp_attribute', 'has_website', '{"text": "Pas de site"}', 'N''a pas de site web', 'model_extraction', 0.9, $2, $3, 'On n''a pas de site', 'Mme Durand', '2026-11-03T12:00:00Z', now()) returning id`,
      [accountId, source, segment],
    )
  ).rows[0].id;
  proposalId = (
    await createProposal({ db: db.pool, clock }, {
      accountId, origin: 'qualify_lead', actionType: 'create_company', approachId: null, payload: fields,
      preview: { before: null, after: fields }, citations: [{ factId, role: 'supports' }],
    })
  ).id;
});

const post = (path: string, body: unknown) =>
  app.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('a pending proposal is listed with its preview and the exact words that support it', async () => {
  const response = await app.request('/api/proposals?status=pending');
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject([
    {
      id: proposalId,
      accountName: 'Boulangerie synthétique',
      synthetic: true,
      actionType: 'create_company',
      preview: { before: null, after: { city: 'Testville' } },
      citations: [{ statement: "N'a pas de site web", quote: "On n'a pas de site", speaker: 'Mme Durand', authority: 'model_extraction', sourceKind: 'call_transcript', sourceDate: '2026-11-03' }],
    },
  ]);
});

test('approving writes to the CRM and returns the verified result', async () => {
  const response = await post(`/api/proposals/${proposalId}/decision`, { decision: 'approve' });
  expect(await response.json()).toMatchObject({ status: 'verified' });
  expect(await crm.findCompany(accountId)).toMatchObject(fields);
  expect(await (await app.request('/api/proposals?status=pending')).json()).toEqual([]);
});

test('rejecting without a reason is refused and nothing changes', async () => {
  const response = await post(`/api/proposals/${proposalId}/decision`, { decision: 'reject' });
  expect(response.status).toBe(400);
  expect((await response.json()).error).toMatch(/reason/);
  expect(crm.writeCount()).toBe(0);
  expect(await (await app.request('/api/proposals?status=pending')).json()).toHaveLength(1);
});

test('a second decision on the same proposal is a conflict, with a message a person can read', async () => {
  await post(`/api/proposals/${proposalId}/decision`, { decision: 'reject', reason: 'Not a fit.' });
  const response = await post(`/api/proposals/${proposalId}/decision`, { decision: 'approve' });
  expect(response.status).toBe(409);
  expect((await response.json()).error).toMatch(/already rejected/);
  expect(crm.writeCount()).toBe(0);
});

test('a failed write is listed with its reason and can be retried', async () => {
  crm.faults.failNextWrite = true;
  expect(await (await post(`/api/proposals/${proposalId}/decision`, { decision: 'approve' })).json()).toMatchObject({ status: 'failed' });
  expect(await (await app.request('/api/proposals?status=failed')).json()).toMatchObject([{ failure: 'The CRM did not answer in time.' }]);

  expect(await (await post(`/api/proposals/${proposalId}/execute`, {})).json()).toMatchObject({ status: 'verified' });
});

test('results are served as counts with the minimum sample and a reading, even when empty', async () => {
  expect(await (await app.request('/api/results')).json()).toEqual({ minimumPerArm: 30, canSimulate: true, rows: [] });
});

test('outcomes can be simulated in the demo, and the route does not exist anywhere else', async () => {
  expect(await (await post('/api/demo/simulate-week', {})).json()).toEqual({ measured: 1 });

  const real = createApp({ db: db.pool, environment: 'real', crm, crmMode: 'hubspot', clock });
  const refused = await real.request('/api/demo/simulate-week', { method: 'POST' });
  expect(refused.status).toBe(404);
  expect((await (await real.request('/api/results')).json()).canSimulate).toBe(false);
});

test('a proposal carries the lowest confidence among its cited facts, and each fact its own confidence, value and context', async () => {
  const source = (await db.pool.query(`select id from source limit 1`)).rows[0].id;
  const segment = (
    await db.pool.query(
      `insert into source_segment (source_id, ordinal, speaker_role, speaker_label, text, start_char, end_char)
       values ($1, 1, 'us', 'Martin', 'Entendu. Je vous rappelle mardi prochain.', 19, 60) returning id`,
      [source],
    )
  ).rows[0].id;
  const fact = async (type: string, value: object, confidence: number, quote: string) =>
    (
      await db.pool.query(
        `insert into fact (account_id, type, attribute, value, value_text, authority, confidence, source_id, segment_id, quote, speaker_label, valid_from, recorded_at)
         values ($1, $2, $2, $3, $4, 'model_extraction', $5, $6, $7, $4, 'Martin', '2026-11-03T12:00:00Z', now()) returning id`,
        [accountId, type, JSON.stringify(value), quote, confidence, source, segment],
      )
    ).rows[0].id as string;
  const nextStep = await fact('next_step', { text: 'Je vous rappelle mardi prochain', dueText: 'mardi prochain', dueDate: '2026-11-10' }, 1, 'Je vous rappelle mardi prochain');
  const status = await fact('status', { text: 'Entendu', stage: 'curious' }, 0.6, 'Entendu');
  const deal = { name: 'Boulangerie synthétique', amount: 1500 };
  await createProposal({ db: db.pool, clock }, {
    accountId, origin: 'qualify_lead', actionType: 'create_deal', approachId: null, payload: deal,
    preview: { before: null, after: deal }, citations: [{ factId: nextStep, role: 'supports' }, { factId: status, role: 'supports' }],
  });

  const listed = (await (await app.request('/api/proposals?status=pending')).json()) as { actionType: string; lowestConfidence: number; citations: Record<string, unknown>[] }[];
  const byAction = Object.fromEntries(listed.map((p) => [p.actionType, p]));

  expect(byAction.create_company!.lowestConfidence).toBeCloseTo(0.9);
  expect(byAction.create_deal!.lowestConfidence).toBeCloseTo(0.6);
  expect(byAction.create_deal!.citations).toMatchObject([
    { type: 'next_step', confidence: 1, value: { dueDate: '2026-11-10' }, context: 'Entendu. Je vous rappelle mardi prochain.' },
    { type: 'status', confidence: expect.closeTo(0.6), value: { stage: 'curious' } },
  ]);
});

test('a retry after memory moved answers 409, says why, and the proposal is listed as pending again with the ended fact dated', async () => {
  crm.faults.failNextWrite = true;
  await post(`/api/proposals/${proposalId}/decision`, { decision: 'approve' });
  const fact = (await db.pool.query(`select f.* from proposal_citation c join fact f on f.id = c.fact_id where c.proposal_id = $1`, [proposalId])).rows[0];
  const copy = (
    await db.pool.query(
      `insert into fact (account_id, type, attribute, value, value_text, authority, confidence, source_id, segment_id, quote, speaker_label, valid_from, valid_to, recorded_at)
       select account_id, type, attribute, value, value_text, authority, confidence, source_id, segment_id, quote, speaker_label, valid_from, '2026-11-17T12:00:00Z', now()
       from fact where id = $1 returning id`,
      [fact.id],
    )
  ).rows[0].id;
  await db.pool.query('update fact set superseded_at = now(), superseded_by = $2 where id = $1', [fact.id, copy]);

  const response = await post(`/api/proposals/${proposalId}/execute`, {});
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ status: 'pending', error: expect.stringMatching(/Memory changed since this proposal was approved.*waiting for your approval again/) });
  expect(crm.companies.size).toBe(0);

  expect(await (await app.request('/api/proposals?status=failed')).json()).toEqual([]);
  expect(await (await app.request('/api/proposals?status=pending')).json()).toMatchObject([{ id: proposalId, citations: [{ endedAt: '2026-11-17' }] }]);
});
