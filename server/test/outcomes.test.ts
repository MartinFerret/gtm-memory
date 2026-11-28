import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { qualifyLead } from '../src/decision/qualify-lead.ts';
import { EnvironmentMismatchError } from '../src/environment.ts';
import type { Candidate } from '../src/extraction/candidate.ts';
import { recordFirstOutbound, runDueOutcomeChecks } from '../src/measurement/outcomes.ts';
import { getScoreboard, MIN_ACCOUNTS_PER_ARM } from '../src/measurement/scoreboard.ts';
import { updateMemory } from '../src/memory/update-memory.ts';
import { fixedClock } from '../src/ports/clock.ts';
import { fakeCrm } from '../src/ports/crm.ts';
import { scriptedModel } from '../src/ports/model.ts';
import { simulatedObserver } from '../src/ports/outcome-observer.ts';
import { createTestDb, type TestDb } from './helpers/test-db.ts';

let db: TestDb;
let clock: ReturnType<typeof fixedClock>;
const noModel = scriptedModel(() => {
  throw new Error('no model call expected');
});
const replies = simulatedObserver(() => ({ replied: true, meetingBooked: false, dealAdvanced: false, opened: true }));
const silence = simulatedObserver(() => ({ replied: false, meetingBooked: false, dealAdvanced: false }));

beforeAll(async () => {
  db = await createTestDb();
});
afterAll(() => db.dispose());
beforeEach(async () => {
  await db.pool.query('truncate account, source, approach, audit_log cascade');
  clock = fixedClock('2026-11-04T09:00:00Z');
  await db.pool.query(
    `insert into approach (segment, angle, channel, applies_to)
     values ('Boulangerie sans site', 'Avis Google non exploités', 'email', '{"sectorIncludes": ["boulangerie"], "hasWebsite": false}')`,
  );
});

const fact = (type: Candidate['type'], attribute: string, value: Candidate['value'], text: string): Candidate => ({
  type, attribute, value, valueText: text, segmentOrdinal: 0, quote: text, quoteStart: 0, quoteEnd: text.length,
  speakerRole: 'prospect', speakerLabel: null, confidence: 1,
});

/** A bakery with no website and a budget, in the given arm. */
async function bakery(arm: 'treatment' | 'holdout', name = 'Boulangerie synthétique') {
  const id = (await db.pool.query(`insert into account (display_name, arm, synthetic) values ($1, $2, true) returning id`, [name, arm])).rows[0].id as string;
  const source = (
    await db.pool.query(
      `insert into source (kind, account_id, content_hash, occurred_at, synthetic) values ('lead_record', $1, gen_random_uuid()::text, '2026-11-03T12:00:00Z', true) returning id`,
      [id],
    )
  ).rows[0].id;
  await updateMemory({ db: db.pool, model: noModel, clock }, {
    accountId: id, sourceId: source, sourceDate: '2026-11-03', authority: 'third_party_data',
    candidates: [
      fact('icp_attribute', 'sector', { text: 'Boulangerie' }, 'Boulangerie'),
      fact('icp_attribute', 'has_website', { text: 'No website', present: false }, 'No website'),
      fact('budget', 'budget', { amount: 1500, currency: 'EUR', text: 'Budget de 1500 euros' }, 'Budget de 1500 euros'),
    ],
  });
  return id;
}

const contact = (accountId: string) => recordFirstOutbound({ db: db.pool, clock }, { accountId, at: clock.now() });
const measure = (observer = replies, environment: 'demo' | 'real' = 'demo') =>
  runDueOutcomeChecks({ db: db.pool, observer, clock, environment });
const checks = async () =>
  (await db.pool.query(`select window_days, checked_at is not null as done, replied, simulated from outcome_check order by window_days`)).rows;

describe('the outcome clock starts at first contact, in both arms', () => {
  test('checks are planned at 7 and 30 days, and a later contact does not move them', async () => {
    const id = await bakery('holdout');
    await contact(id);
    const due = async () => (await db.pool.query(`select window_days, due_at from outcome_check order by window_days`)).rows.map((r) => [r.window_days, r.due_at.toISOString().slice(0, 10)]);
    expect(await due()).toEqual([[7, '2026-11-11'], [30, '2026-12-04']]);

    clock.advanceDays(3);
    await contact(id);
    expect(await due()).toEqual([[7, '2026-11-11'], [30, '2026-12-04']]);
  });

  test('nothing is measured before a check is due', async () => {
    await contact(await bakery('treatment'));
    clock.advanceDays(6);
    expect(await measure()).toEqual({ measured: 0 });
  });

  test('seven days later the 7-day check runs once; the 30-day check waits', async () => {
    await contact(await bakery('treatment'));
    clock.advanceDays(7);

    expect(await measure()).toEqual({ measured: 1 });
    expect(await measure()).toEqual({ measured: 0 });
    expect(await checks()).toEqual([
      { window_days: 7, done: true, replied: true, simulated: true },
      { window_days: 30, done: false, replied: null, simulated: false },
    ]);
  });
});

describe('an outcome is written back into memory as evidence', () => {
  test('it becomes a fact with measured authority, tied to the approach and recorded as a decision', async () => {
    const id = await bakery('treatment');
    await contact(id);
    clock.advanceDays(7);
    await measure();

    const { rows } = await db.pool.query(`select type, authority, value, value_text from fact where type = 'approach_outcome'`);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ authority: 'measured_outcome', value: { windowDays: 7, arm: 'treatment', replied: true, simulated: true } });
    expect(rows[0].value_text).toContain('a reply within 7 days');
    expect(rows[0].value_text).toContain('[simulated]');
    const decision = await db.pool.query(`select operation, decided_by from memory_decision where reason like 'Measured outcome%'`);
    expect(decision.rows).toEqual([{ operation: 'add', decided_by: 'rule' }]);
  });

  test('the next similar account gets a proposal that cites this evidence, for or against', async () => {
    const first = await bakery('treatment', 'Première boulangerie synthétique');
    const second = await bakery('treatment', 'Deuxième boulangerie synthétique');
    await contact(first);
    await contact(second);
    clock.advanceDays(7);
    await runDueOutcomeChecks({
      db: db.pool, clock, environment: 'demo',
      observer: simulatedObserver(({ accountId }) => ({ replied: accountId === first, meetingBooked: false, dealAdvanced: false })),
    });

    const third = await bakery('treatment', 'Troisième boulangerie synthétique');
    await qualifyLead({ db: db.pool, crm: fakeCrm(), clock }, { accountId: third });

    const cited = await db.pool.query(
      `select c.role, a.display_name from proposal_citation c join proposal p on p.id = c.proposal_id
       join fact f on f.id = c.fact_id join account a on a.id = f.account_id
       where p.account_id = $1 and p.action_type = 'create_deal' and f.type = 'approach_outcome' order by a.display_name`,
      [third],
    );
    expect(cited.rows).toEqual([
      { role: 'evidence_against', display_name: 'Deuxième boulangerie synthétique' },
      { role: 'evidence_for', display_name: 'Première boulangerie synthétique' },
    ]);
  });

  test('a simulated outcome is refused outside the demo environment', async () => {
    await contact(await bakery('treatment'));
    clock.advanceDays(7);
    await expect(measure(replies, 'real')).rejects.toThrow(EnvironmentMismatchError);
    expect((await checks())[0]).toMatchObject({ done: false });
  });
});

describe('the holdout is measured and never acted on', () => {
  test('a holdout account gets outcomes, and still no proposal', async () => {
    const id = await bakery('holdout');
    await contact(id);
    clock.advanceDays(7);
    await measure(silence);

    expect((await checks())[0]).toMatchObject({ done: true, replied: false });
    expect(await qualifyLead({ db: db.pool, crm: fakeCrm(), clock }, { accountId: id })).toMatchObject({ proposals: [], notProposed: 'holdout' });
  });
});

describe('the scoreboard reports counts and says what they are worth', () => {
  test('both arms side by side, with "sample too small" under the minimum, and no opens anywhere', async () => {
    for (const arm of ['treatment', 'treatment', 'holdout'] as const) await contact(await bakery(arm, `Boulangerie synthétique ${arm} ${Math.random()}`));
    clock.advanceDays(7);
    await measure();

    const board = await getScoreboard(db.pool);
    expect(board).toHaveLength(1);
    expect(board[0]).toMatchObject({
      approach: { segment: 'Boulangerie sans site', angle: 'Avis Google non exploités', channel: 'email' },
      windowDays: 7,
      treatment: { accounts: 2, replied: 2, meetings: 0, dealsAdvanced: 0 },
      holdout: { accounts: 1, replied: 1 },
      enoughSample: false,
    });
    expect(board[0]!.reading).toContain('Sample too small to conclude: 2 treated and 1 holdout accounts measured');
    expect(board[0]!.reading).toContain(`${MIN_ACCOUNTS_PER_ARM} needed in each arm`);
    expect(board[0]!.reading).toContain('simulated');
    expect(JSON.stringify(board)).not.toMatch(/open/i);
  });
});
