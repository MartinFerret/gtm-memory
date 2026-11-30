import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { assignArm, identityKeys } from '../src/memory/identity.ts';
import { fixedClock } from '../src/ports/clock.ts';
import { fakeLeadSource } from '../src/ports/lead-source.ts';
import { scriptedModel } from '../src/ports/model.ts';
import { ingestLeads } from '../src/sources/ingest-leads.ts';
import { createTestDb, type TestDb } from './helpers/test-db.ts';

let db: TestDb;
let dataDir: string;
const clock = fixedClock('2026-11-02T09:00:00Z');
const model = scriptedModel(() => {
  throw new Error('no model call expected');
});
const request = { actor: 'compass/crawler-google-places', input: { search: 'boulangerie', city: 'Testville' } };

beforeAll(async () => {
  db = await createTestDb();
  dataDir = await mkdtemp(join(tmpdir(), 'gtm-test-'));
});
afterAll(async () => {
  await db.dispose();
  await rm(dataDir, { recursive: true, force: true });
});
beforeEach(() => db.pool.query('truncate account, lead_scrape_run, source cascade'));

/** A synthetic Google Maps record in the shape the scraper returns. */
const place = (n: number, extra: Record<string, unknown> = {}) => ({
  placeId: `ChIJ-synthetic-${String(n).padStart(4, '0')}`,
  title: `Commerce synthétique ${n}`,
  categoryName: 'Boulangerie',
  city: 'Testville',
  countryCode: 'FR',
  ...extra,
});

const ingest = (items: unknown[], source = fakeLeadSource({ costUsd: '0.0123', items })) =>
  ingestLeads({ db: db.pool, leadSource: source, model, clock, environment: 'demo', dataDir }, request).then((result) => ({ result, source }));

const count = async (table: string) =>
  Number((await db.pool.query(`select count(*) from ${table}`)).rows[0].count);

const keysOf = async (placeId: string) =>
  (
    await db.pool.query(
      `select k2.kind, k2.value from account_key k1
       join account_key k2 using (account_id)
       where k1.kind = 'place_id' and k1.value = $1 order by k2.kind`,
      [placeId],
    )
  ).rows.map((r) => `${r.kind}:${r.value}`);

describe('a scrape is paid for once', () => {
  test('the same input is served from the cache: no second provider call, no new row', async () => {
    const items = [place(1), place(2)];
    const { result: first, source } = await ingest(items);
    expect(first).toMatchObject({ cached: false, accountsCreated: 2 });

    const { result: second } = await ingest(items, source);

    expect(second).toMatchObject({ cached: true, accountsCreated: 0, accountsMatched: 2 });
    expect(source.calls).toBe(1);
    expect(await count('lead_scrape_run')).toBe(1);
    expect(await count('account')).toBe(2);
    expect(await count('source')).toBe(2);
  });

  test('the cost is stored exactly as the provider reported it', async () => {
    await ingest([place(1)], fakeLeadSource({ costUsd: '0.0041234567', items: [place(1)] }));
    const { rows } = await db.pool.query('select cost_usd::text, item_count from lead_scrape_run');
    expect(rows).toEqual([{ cost_usd: '0.0041234567', item_count: 1 }]);
  });
});

describe('identity keys', () => {
  test('a business with a website gets its registrable domain and its phone in E.164', async () => {
    await ingest([place(1, { website: 'https://www.boulangerie-synthetique.example/contact', phone: '01 99 00 12 34' })]);
    expect(await keysOf('ChIJ-synthetic-0001')).toEqual([
      'domain:boulangerie-synthetique.example',
      'phone:+33199001234',
      'place_id:ChIJ-synthetic-0001',
    ]);
  });

  test('a business with no website is identified without a domain', async () => {
    await ingest([place(1, { phone: '01 99 00 12 34' })]);
    expect(await keysOf('ChIJ-synthetic-0001')).toEqual(['phone:+33199001234', 'place_id:ChIJ-synthetic-0001']);
  });

  test('a page on a shared host or a shared mailbox address is never a domain key', async () => {
    await ingest([
      place(1, { website: 'https://www.social.example/commerce.synthetique', emails: ['commerce.synthetique@webmail.example'] }),
    ]);
    expect(await keysOf('ChIJ-synthetic-0001')).toEqual(['place_id:ChIJ-synthetic-0001']);
  });

  test('the real shared hosts are covered too: Facebook and gmail.com, named as bare domains so no page or address is invented', () => {
    expect(identityKeys({ placeId: 'p', website: 'https://www.facebook.com', emails: ['gmail.com'] })).toEqual([{ kind: 'place_id', value: 'p' }]);
  });

  test("the domain of a business's own email address is a key", async () => {
    await ingest([place(1, { emails: ['contact@atelier-synthetique.example'] })]);
    expect(await keysOf('ChIJ-synthetic-0001')).toContain('domain:atelier-synthetique.example');
  });

  test('two records that share a phone are one account', async () => {
    const { result } = await ingest([place(1, { phone: '01 99 00 12 34' }), place(2, { phone: '+33 1 99 00 12 34' })]);
    expect(result).toMatchObject({ accountsCreated: 1, accountsMatched: 1 });
    expect(await keysOf('ChIJ-synthetic-0001')).toContain('place_id:ChIJ-synthetic-0002');
  });

  test('a record that fails validation is reported and does not stop the others', async () => {
    const { result } = await ingest([{ title: 'no place id' }, place(2)]);
    expect(result).toMatchObject({ accountsCreated: 1, rejected: 1 });
  });
});

describe('what the lead record states enters memory as third-party data', () => {
  test('sector, location and whether there is a website, without any model call', async () => {
    await ingest([place(1, { phone: '01 99 00 12 34' })]);
    const { rows } = await db.pool.query(
      `select attribute, value_text, authority, quote, value->'present' as present from fact order by attribute`,
    );
    expect(rows).toEqual([
      { attribute: 'has_website', value_text: 'No website', authority: 'third_party_data', quote: null, present: false },
      { attribute: 'location', value_text: 'Testville', authority: 'third_party_data', quote: null, present: null },
      { attribute: 'sector', value_text: 'Boulangerie', authority: 'third_party_data', quote: null, present: null },
    ]);
  });

  test('seeing the same record again adds no fact and no decision', async () => {
    const items = [place(1)];
    const { source } = await ingest(items);
    await ingest(items, source);
    expect(await count('fact')).toBe(3);
    expect(await count('memory_decision')).toBe(3);
  });
});

describe('arms', () => {
  test('an account keeps its arm when it is seen again', async () => {
    const items = Array.from({ length: 30 }, (_, i) => place(i));
    const { source } = await ingest(items);
    const before = (await db.pool.query('select id, arm from account order by id')).rows;

    await ingest(items, source);
    await ingestLeads(
      { db: db.pool, leadSource: fakeLeadSource({ costUsd: '0', items }), model, clock, environment: 'demo', dataDir },
      { ...request, input: { ...request.input, page: 2 } },
    );

    expect((await db.pool.query('select id, arm from account order by id')).rows).toEqual(before);
  });

  // The share is a property of the assignment itself: measured on the function, over many keys,
  // without writing 2,000 accounts (that took 17 s and timed out on a slow CI machine).
  test('about one account in five lands in the holdout', () => {
    const arms = Array.from({ length: 2000 }, (_, i) => assignArm({ kind: 'place_id', value: place(i).placeId }));
    const share = arms.filter((arm) => arm === 'holdout').length / arms.length;
    expect(share).toBeGreaterThan(0.17);
    expect(share).toBeLessThan(0.23);
  });

  test('an ingested account gets the arm its first key gives, and both arms occur', async () => {
    await ingest(Array.from({ length: 60 }, (_, i) => place(i)));
    const stored = (
      await db.pool.query(`select k.value, a.arm from account a join account_key k on k.account_id = a.id where k.kind = 'place_id'`)
    ).rows as { value: string; arm: string }[];
    expect(stored).toHaveLength(60);
    for (const { value, arm } of stored) expect(arm).toBe(assignArm({ kind: 'place_id', value }));
    expect(new Set(stored.map((r) => r.arm))).toEqual(new Set(['treatment', 'holdout']));
  });
});
