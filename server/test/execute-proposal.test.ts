import { trace } from '@opentelemetry/api';
import { TracerProvider } from '@opentelemetry/sdk-trace';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { createProposal } from '../src/decision/qualify-lead.ts';
import { EnvironmentMismatchError } from '../src/environment.ts';
import { decideProposal, executeProposal, ProposalChangedError, ProposalStateError } from '../src/execution/execute-proposal.ts';
import { fixedClock } from '../src/ports/clock.ts';
import { fakeCrm } from '../src/ports/crm.ts';
import { createTestDb, type TestDb } from './helpers/test-db.ts';

let db: TestDb;
let crm: ReturnType<typeof fakeCrm>;
let accountId: string;
let factId: string;
const clock = fixedClock('2026-11-04T09:00:00Z');

beforeAll(async () => {
  db = await createTestDb();
  trace.setGlobalTracerProvider(new TracerProvider());
});
afterAll(() => db.dispose());
beforeEach(async () => {
  await db.pool.query('truncate account, source, approach, audit_log cascade');
  crm = fakeCrm();
  accountId = (await db.pool.query(`insert into account (display_name, arm, synthetic) values ('Boulangerie synthétique', 'treatment', true) returning id`)).rows[0].id;
  const source = await db.pool.query(
    `insert into source (kind, account_id, content_hash, occurred_at, synthetic) values ('lead_record', $1, gen_random_uuid()::text, now(), true) returning id`,
    [accountId],
  );
  factId = (
    await db.pool.query(
      `insert into fact (account_id, type, attribute, value, value_text, authority, confidence, source_id, valid_from, recorded_at)
       values ($1, 'icp_attribute', 'sector', '{"text": "Boulangerie"}', 'Boulangerie', 'third_party_data', 1, $2, now(), now()) returning id`,
      [accountId, source.rows[0].id],
    )
  ).rows[0].id;
});

const deps = (environment: 'demo' | 'real' = 'demo') => ({ db: db.pool, crm, clock, environment });
const companyFields = { name: 'Boulangerie synthétique', domain: null, phone: '+33199001234', city: 'Testville' };

async function propose(actionType: 'create_company' | 'create_deal', payload: Record<string, unknown>) {
  const p = await createProposal(deps(), {
    accountId, origin: 'qualify_lead', actionType, approachId: null, payload, preview: { before: null, after: payload },
    citations: [{ factId, role: 'supports' }],
  });
  return p.id;
}
const statusOf = async (id: string) => (await db.pool.query('select status from proposal where id = $1', [id])).rows[0].status;
const events = async () => (await db.pool.query('select event from audit_log order by seq')).rows.map((r) => r.event);

describe('nothing reaches the CRM without approval', () => {
  test('a pending proposal cannot be executed, and the CRM receives no call', async () => {
    const id = await propose('create_company', companyFields);
    await expect(executeProposal(deps(), { proposalId: id })).rejects.toThrow(ProposalStateError);
    expect(crm.writeCount()).toBe(0);
  });

  test('a rejected proposal cannot be executed, and rejecting needs a reason', async () => {
    const id = await propose('create_company', companyFields);
    await expect(decideProposal(deps(), { proposalId: id, decision: 'reject' })).rejects.toThrow(/reason/);
    await decideProposal(deps(), { proposalId: id, decision: 'reject', reason: 'Already a client of a friend.' });

    await expect(executeProposal(deps(), { proposalId: id })).rejects.toThrow(ProposalStateError);
    expect(crm.writeCount()).toBe(0);
    expect((await db.pool.query('select status, decision_reason, decided_by from proposal')).rows).toEqual([
      { status: 'rejected', decision_reason: 'Already a client of a friend.', decided_by: 'human' },
    ]);
  });

  test('a decision cannot be changed once made', async () => {
    const id = await propose('create_company', companyFields);
    await decideProposal(deps(), { proposalId: id, decision: 'approve' });
    await expect(decideProposal(deps(), { proposalId: id, decision: 'reject', reason: 'x' })).rejects.toThrow(ProposalStateError);
  });
});

describe('nothing synthetic is written to the real CRM', () => {
  test('in the real environment a synthetic account cannot be approved: the proposal stays pending and the CRM receives no call', async () => {
    const id = await propose('create_company', companyFields);
    await expect(decideProposal(deps('real'), { proposalId: id, decision: 'approve' })).rejects.toThrow(EnvironmentMismatchError);
    expect(await statusOf(id)).toBe('pending');
    expect(crm.writeCount()).toBe(0);
  });

  test('a synthetic proposal that was approved some other way is still refused at execution, and stays approved', async () => {
    const id = await propose('create_company', companyFields);
    await decideProposal(deps('demo'), { proposalId: id, decision: 'approve' });
    await expect(executeProposal(deps('real'), { proposalId: id })).rejects.toThrow(/synthetic account/);
    expect(await statusOf(id)).toBe('approved');
    expect(crm.writeCount()).toBe(0);
    expect(await db.pool.query('select 1 from action_execution')).toMatchObject({ rowCount: 0 });
  });

  test('it can still be rejected, with a reason', async () => {
    const id = await propose('create_company', companyFields);
    await decideProposal(deps('real'), { proposalId: id, decision: 'reject', reason: 'Synthetic row in the real database.' });
    expect(await statusOf(id)).toBe('rejected');
  });

  test('a real account goes through in the real environment', async () => {
    await db.pool.query('update account set synthetic = false where id = $1', [accountId]);
    const id = await propose('create_company', companyFields);
    await decideProposal(deps('real'), { proposalId: id, decision: 'approve' });
    expect(await executeProposal(deps('real'), { proposalId: id })).toMatchObject({ status: 'verified' });
    expect(crm.companies.size).toBe(1);
  });
});

describe('an approved proposal is written, then read back', () => {
  test('the company is created and the proposal is verified only after the CRM confirms it', async () => {
    const id = await propose('create_company', companyFields);
    await decideProposal(deps(), { proposalId: id, decision: 'approve' });

    const result = await executeProposal(deps(), { proposalId: id });

    expect(result).toMatchObject({ status: 'verified' });
    expect(await crm.findCompany(accountId)).toMatchObject(companyFields);
    const [execution] = (await db.pool.query('select * from action_execution')).rows;
    expect(execution).toMatchObject({ attempt: 1, write_status: 'written', crm_object_type: 'company', verification: { outcome: 'done', expected: companyFields } });
    expect(execution.verified_at).not.toBeNull();
    expect(await events()).toEqual(['proposal_created', 'proposal_approved', 'crm_write', 'proposal_verified']);
  });

  test('an edited proposal writes the edited values and keeps the original', async () => {
    const id = await propose('create_company', companyFields);
    await decideProposal(deps(), { proposalId: id, decision: 'approve', editedPayload: { ...companyFields, city: 'Autreville' } });
    await executeProposal(deps(), { proposalId: id });

    expect((await crm.findCompany(accountId))?.city).toBe('Autreville');
    const { rows } = await db.pool.query('select payload, edited_payload from proposal');
    expect(rows[0].payload.city).toBe('Testville');
    expect(rows[0].edited_payload.city).toBe('Autreville');
  });

  test('executing twice creates one company and writes to the CRM once', async () => {
    const id = await propose('create_company', companyFields);
    await decideProposal(deps(), { proposalId: id, decision: 'approve' });
    const first = await executeProposal(deps(), { proposalId: id });
    const second = await executeProposal(deps(), { proposalId: id });

    expect(second).toEqual(first);
    expect(crm.companies.size).toBe(1);
    expect(crm.writeCount()).toBe(1);
  });

  test('a write that times out can be retried and still gives one company', async () => {
    const id = await propose('create_company', companyFields);
    await decideProposal(deps(), { proposalId: id, decision: 'approve' });
    crm.faults.failNextWrite = true;

    const failed = await executeProposal(deps(), { proposalId: id });
    expect(failed.status).toBe('failed');
    expect(await statusOf(id)).toBe('failed');

    const retried = await executeProposal(deps(), { proposalId: id });
    expect(retried.status).toBe('verified');
    expect(crm.companies.size).toBe(1);
    expect((await db.pool.query('select attempt, write_status from action_execution order by attempt')).rows).toEqual([
      { attempt: 1, write_status: 'error' },
      { attempt: 2, write_status: 'written' },
    ]);
  });

  test('a write that went through but whose answer was lost is retried without creating a second company', async () => {
    const id = await propose('create_company', companyFields);
    await decideProposal(deps(), { proposalId: id, decision: 'approve' });
    crm.faults.loseNextAnswer = true;

    expect((await executeProposal(deps(), { proposalId: id })).status).toBe('failed');
    // The first attempt half-succeeded: the CRM holds the company, we do not know it.
    expect(crm.companies.size).toBe(1);

    const retried = await executeProposal(deps(), { proposalId: id });
    expect(retried.status).toBe('verified');
    expect(crm.companies.size).toBe(1);
    expect(retried.crmObjectId).toBe([...crm.companies.values()][0]!.id);
  });

  test('a deal written without its note is completed by the retry: one deal, one note', async () => {
    await crm.createCompany(accountId, companyFields);
    const id = await propose('create_deal', { name: 'Boulangerie synthétique', amount: 1500 });
    await decideProposal(deps(), { proposalId: id, decision: 'approve' });
    crm.faults.loseNextAnswer = true;

    expect((await executeProposal(deps(), { proposalId: id })).status).toBe('failed');
    expect(crm.deals.size).toBe(1);
    expect(crm.notes.size).toBe(0);

    expect((await executeProposal(deps(), { proposalId: id })).status).toBe('verified');
    expect((await executeProposal(deps(), { proposalId: id })).status).toBe('verified');
    expect(crm.deals.size).toBe(1);
    expect(crm.notes.size).toBe(1);
  });

  test('when memory moved since the approval, the retry is refused and the proposal waits for approval again', async () => {
    const id = await propose('create_company', companyFields);
    await decideProposal(deps(), { proposalId: id, decision: 'approve', editedPayload: { ...companyFields, city: 'Autreville' } });
    crm.faults.failNextWrite = true;
    expect((await executeProposal(deps(), { proposalId: id })).status).toBe('failed');
    const writesBefore = crm.writeCount();

    // The cited fact stops being true.
    await db.pool.query('update fact set superseded_at = now() where id = $1', [factId]);

    await expect(executeProposal(deps(), { proposalId: id })).rejects.toThrow(ProposalChangedError);
    await expect(executeProposal(deps(), { proposalId: id })).rejects.toThrow(/Only a proposal approved by the operator/);
    expect(crm.writeCount()).toBe(writesBefore);
    expect(crm.companies.size).toBe(0);
    expect((await db.pool.query('select status, decided_by, decided_at, edited_payload from proposal where id = $1', [id])).rows[0]).toEqual({
      status: 'pending', decided_by: null, decided_at: null, edited_payload: null,
    });
    expect(await events()).toContain('proposal_returned_to_pending');

    // The operator looks again and approves: the write goes through.
    await decideProposal(deps(), { proposalId: id, decision: 'approve' });
    expect((await executeProposal(deps(), { proposalId: id })).status).toBe('verified');
  });

  test('a retry goes through when the cited facts still hold', async () => {
    const id = await propose('create_company', companyFields);
    await decideProposal(deps(), { proposalId: id, decision: 'approve' });
    crm.faults.failNextWrite = true;
    await executeProposal(deps(), { proposalId: id });
    expect((await executeProposal(deps(), { proposalId: id })).status).toBe('verified');
  });

  test('when the CRM does not hold what was approved, the proposal fails: it is never marked verified', async () => {
    await crm.createCompany(accountId, companyFields);
    const id = await propose('create_deal', { name: 'Boulangerie synthétique', amount: 1500 });
    await decideProposal(deps(), { proposalId: id, decision: 'approve' });
    crm.faults.dropAmount = true;

    const result = await executeProposal(deps(), { proposalId: id });

    expect(result.status).toBe('failed');
    expect(result.reason).toMatch(/amount/);
    const [execution] = (await db.pool.query('select verification, verified_at from action_execution')).rows;
    expect(execution).toMatchObject({ verified_at: null, verification: { outcome: 'not_done', expected: { amount: 1500 }, observed: { amount: null } } });
    expect(await events()).toContain('proposal_failed');
  });
});

describe('a deal carries the trace of the run that made it', () => {
  test('the deal gets a note with the cited facts and the trace ID, and the mapping is stored', async () => {
    await crm.createCompany(accountId, companyFields);
    const id = await propose('create_deal', { name: 'Boulangerie synthétique', amount: 1500 });
    await decideProposal(deps(), { proposalId: id, decision: 'approve' });

    const result = await executeProposal(deps(), { proposalId: id });

    expect(result.status).toBe('verified');
    const note = await crm.findDealNote(accountId, id);
    const [execution] = (await db.pool.query('select trace_id, crm_object_type from action_execution')).rows;
    expect(execution.crm_object_type).toBe('deal');
    expect(execution.trace_id).toMatch(/^[0-9a-f]{32}$/);
    expect(note?.body).toContain(`gtm-trace: ${execution.trace_id}`);
    expect(note?.body).toContain('Boulangerie');
  });

  test('a deal approved before its company fails with a message that says what to do', async () => {
    const id = await propose('create_deal', { name: 'Boulangerie synthétique', amount: null });
    await decideProposal(deps(), { proposalId: id, decision: 'approve' });
    const result = await executeProposal(deps(), { proposalId: id });
    expect(result).toMatchObject({ status: 'failed' });
    expect(result.reason).toMatch(/company first/i);
  });
});
