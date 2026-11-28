import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { createProposal, qualifyLead } from '../src/decision/qualify-lead.ts';
import type { Candidate } from '../src/extraction/candidate.ts';
import type { Authority } from '../src/memory/authority.ts';
import { updateMemory } from '../src/memory/update-memory.ts';
import { fixedClock } from '../src/ports/clock.ts';
import { fakeCrm } from '../src/ports/crm.ts';
import { scriptedModel } from '../src/ports/model.ts';
import { createTestDb, type TestDb } from './helpers/test-db.ts';

let db: TestDb;
let crm: ReturnType<typeof fakeCrm>;
const clock = fixedClock('2026-11-03T18:00:00Z');
const noModel = scriptedModel(() => {
  throw new Error('no model call expected');
});

beforeAll(async () => {
  db = await createTestDb();
});
afterAll(() => db.dispose());
beforeEach(async () => {
  await db.pool.query('truncate account, source, approach, audit_log cascade');
  crm = fakeCrm();
  await db.pool.query(
    `insert into approach (segment, angle, channel, applies_to)
     values ('Boulangerie sans site', 'Avis Google non exploités', 'email', '{"sectorIncludes": ["boulangerie"], "hasWebsite": false}')`,
  );
});

async function account(arm: 'treatment' | 'holdout' = 'treatment') {
  const { rows } = await db.pool.query(
    `insert into account (display_name, arm, synthetic) values ('Boulangerie synthétique', $1, true) returning id`,
    [arm],
  );
  return rows[0].id as string;
}

const fact = (type: Candidate['type'], attribute: string, value: Candidate['value'], text: string): Candidate => ({
  type, attribute, value, valueText: text, segmentOrdinal: 0, quote: text, quoteStart: 0, quoteEnd: text.length,
  speakerRole: 'prospect', speakerLabel: 'Mme Durand', confidence: 0.9,
});

async function remember(accountId: string, authority: Authority, candidates: Candidate[]) {
  const text = candidates.map((c) => c.quote).join(' | ');
  const s = await db.pool.query(
    `insert into source (kind, account_id, content_hash, occurred_at, synthetic) values ('call_transcript', $1, gen_random_uuid()::text, '2026-11-03T12:00:00Z', true) returning id`,
    [accountId],
  );
  await db.pool.query(
    `insert into source_segment (source_id, ordinal, speaker_role, text, start_char, end_char) values ($1, 0, 'prospect', $2, 0, $3)`,
    [s.rows[0].id, text, text.length],
  );
  await updateMemory({ db: db.pool, model: noModel, clock }, { accountId, sourceId: s.rows[0].id, sourceDate: '2026-11-03', authority, candidates });
}

/** A bakery with no website (from Google Maps), a budget and a next step (from a call). */
async function qualifiedBakery(arm: 'treatment' | 'holdout' = 'treatment') {
  const id = await account(arm);
  await remember(id, 'third_party_data', [
    fact('icp_attribute', 'sector', { text: 'Boulangerie' }, 'Boulangerie'),
    fact('icp_attribute', 'has_website', { text: 'No website', present: false }, 'No website'),
    fact('icp_attribute', 'location', { text: 'Testville' }, 'Testville'),
  ]);
  await remember(id, 'model_extraction', [
    fact('budget', 'budget', { amount: 1500, currency: 'EUR', text: 'Budget de 1500 euros' }, 'Pas plus de 1500 euros'),
    fact('next_step', 'next_step', { text: 'Rappeler avec une proposition', dueDate: '2026-11-10', dueText: 'mardi prochain' }, 'Je vous rappelle mardi prochain'),
  ]);
  return id;
}

const qualify = (accountId: string) => qualifyLead({ db: db.pool, crm, clock }, { accountId });
const proposals = async () =>
  (await db.pool.query('select * from proposal order by action_type')).rows;
const auditEvents = async () => (await db.pool.query('select event, detail from audit_log order by seq')).rows;

describe('a qualified lead gets proposals a human can judge', () => {
  test('a company and a deal are proposed, each with a before/after preview', async () => {
    const id = await qualifiedBakery();
    const result = await qualify(id);

    expect(result.proposals.map((p) => p.actionType).sort()).toEqual(['create_company', 'create_deal']);
    const [company, deal] = await proposals();
    expect(company).toMatchObject({
      status: 'pending',
      origin: 'qualify_lead',
      preview: { before: null, after: { name: 'Boulangerie synthétique', city: 'Testville' } },
    });
    expect(deal).toMatchObject({
      status: 'pending',
      payload: { amount: 1500 },
      preview: { before: null, after: { name: 'Boulangerie synthétique', amount: 1500 } },
    });
  });

  test('each proposal cites the facts behind it, and the deal names its approach', async () => {
    const id = await qualifiedBakery();
    await qualify(id);

    const cited = await db.pool.query(
      `select p.action_type, f.type, f.attribute from proposal_citation c
       join proposal p on p.id = c.proposal_id join fact f on f.id = c.fact_id order by 1, 2, 3`,
    );
    expect(cited.rows.map((r) => `${r.action_type}:${r.attribute}`)).toEqual([
      'create_company:has_website', 'create_company:location', 'create_company:sector',
      'create_deal:budget', 'create_deal:has_website', 'create_deal:sector', 'create_deal:next_step',
    ]);
    const deal = (await proposals())[1];
    const approach = await db.pool.query('select segment, angle, channel from approach where id = $1', [deal.approach_id]);
    expect(approach.rows[0]).toEqual({ segment: 'Boulangerie sans site', angle: 'Avis Google non exploités', channel: 'email' });
  });

  test('asking twice gives the same proposals, not two of each', async () => {
    const id = await qualifiedBakery();
    const first = await qualify(id);
    const second = await qualify(id);

    expect(await proposals()).toHaveLength(2);
    expect(second.proposals.map((p) => p.id).sort()).toEqual(first.proposals.map((p) => p.id).sort());
    expect((await auditEvents()).filter((e) => e.event === 'proposal_created')).toHaveLength(2);
  });

  test('a company already in the CRM is not proposed again', async () => {
    const id = await qualifiedBakery();
    crm.companies.set(id, { id: 'crm-1', name: 'Boulangerie synthétique', domain: null, phone: null, city: 'Testville' });

    const result = await qualify(id);

    expect(result.proposals.map((p) => p.actionType)).toEqual(['create_deal']);
  });

  test('a lead known only from Google Maps gets a company proposal, and no deal before a conversation', async () => {
    const id = await account();
    await remember(id, 'third_party_data', [
      fact('icp_attribute', 'sector', { text: 'Boulangerie' }, 'Boulangerie'),
      fact('icp_attribute', 'has_website', { text: 'No website', present: false }, 'No website'),
    ]);
    expect((await qualify(id)).proposals.map((p) => p.actionType)).toEqual(['create_company']);
  });
});

describe('when nothing is proposed, the reason is recorded', () => {
  test('a holdout account never gets a proposal', async () => {
    const id = await qualifiedBakery('holdout');
    const result = await qualify(id);

    expect(result).toMatchObject({ proposals: [], notProposed: 'holdout' });
    expect(await proposals()).toEqual([]);
    expect(await auditEvents()).toMatchObject([{ event: 'proposal_not_made', detail: { reason: 'holdout' } }]);
  });

  test('the database itself refuses a proposal for a holdout account', async () => {
    const id = await account('holdout');
    await expect(
      db.pool.query(
        `insert into proposal (account_id, origin, action_type, payload, preview, idempotency_key, created_at)
         values ($1, 'qualify_lead', 'create_company', '{}', '{}', 'k', now())`,
        [id],
      ),
    ).rejects.toThrow(/holdout/);
  });

  test('an account outside every approach is not proposed', async () => {
    const id = await account();
    await remember(id, 'third_party_data', [
      fact('icp_attribute', 'sector', { text: 'Cabinet comptable' }, 'Cabinet comptable'),
      fact('icp_attribute', 'has_website', { text: 'Has a website', present: true }, 'Has a website'),
    ]);
    expect(await qualify(id)).toMatchObject({ proposals: [], notProposed: 'no_matching_approach' });
  });

  test('a prospect who said no is left alone', async () => {
    const id = await qualifiedBakery();
    await remember(id, 'model_extraction', [fact('status', 'status', { stage: 'not_interested', text: 'Pas intéressée' }, 'Franchement non')]);
    expect(await qualify(id)).toMatchObject({ proposals: [], notProposed: 'not_interested' });
  });

  test('an account we know nothing about is not proposed', async () => {
    expect(await qualify(await account())).toMatchObject({ proposals: [], notProposed: 'no_facts' });
  });
});

test('a proposal that cites no fact cannot be created', async () => {
  const id = await account();
  await expect(
    createProposal(
      { db: db.pool, clock },
      { accountId: id, origin: 'qualify_lead', actionType: 'create_company', approachId: null, payload: {}, preview: { before: null, after: {} }, citations: [] },
    ),
  ).rejects.toThrow(/cite at least one fact/);
});
