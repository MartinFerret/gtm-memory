import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type pg from 'pg';
import { z } from 'zod';
import type { Environment } from '../environment.ts';
import { assignArm, identityKeys } from '../memory/identity.ts';
import type { Clock } from '../ports/clock.ts';
import type { LeadScrapeInput, LeadSource } from '../ports/lead-source.ts';

/** The fields we read from a Google Maps scraper record. Everything else stays in the cached dataset. */
const leadRecord = z.object({
  placeId: z.string().min(1),
  title: z.string().min(1),
  categoryName: z.string().optional(),
  website: z.string().optional(),
  phone: z.string().optional(),
  emails: z.array(z.string()).optional(),
  city: z.string().optional(),
  countryCode: z.string().optional(),
});
export type LeadRecord = z.infer<typeof leadRecord>;

export interface IngestLeadsDeps {
  db: pg.Pool;
  leadSource: LeadSource;
  clock: Clock;
  environment: Environment;
  /** Git-ignored directory where raw datasets are kept. */
  dataDir: string;
}

export interface IngestLeadsResult {
  /** True when the dataset came from the cache and the provider was not called. */
  cached: boolean;
  costUsd: string;
  items: number;
  accountsCreated: number;
  accountsMatched: number;
  rejected: number;
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/** Stable JSON: object keys sorted, so the same input always hashes the same. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * Turns a lead scrape into accounts. The provider is called at most once per distinct input;
 * ingesting the same records again creates nothing.
 */
export async function ingestLeads(deps: IngestLeadsDeps, request: LeadScrapeInput): Promise<IngestLeadsResult> {
  const { db } = deps;
  const inputHash = sha256(canonical(request));

  const known = await db.query<{ cost_usd: string; dataset_path: string }>(
    'select cost_usd::text, dataset_path from lead_scrape_run where input_hash = $1',
    [inputHash],
  );

  let items: unknown[];
  let costUsd: string;
  let datasetPath: string;
  const cached = known.rows[0] !== undefined;
  if (known.rows[0]) {
    ({ cost_usd: costUsd, dataset_path: datasetPath } = known.rows[0]);
    items = JSON.parse(await readFile(datasetPath, 'utf8')) as unknown[];
  } else {
    const run = await deps.leadSource.scrape(request);
    ({ items, costUsd } = run);
    // The local copy is the cache: the provider only keeps recent runs.
    datasetPath = join(deps.dataDir, 'scrapes', `${inputHash}.json`);
    await mkdir(join(deps.dataDir, 'scrapes'), { recursive: true });
    await writeFile(datasetPath, JSON.stringify(items));
    await db.query(
      `insert into lead_scrape_run (input_hash, actor, provider_run_id, cost_usd, item_count, dataset_path)
       values ($1, $2, $3, $4, $5, $6)`,
      [inputHash, request.actor, run.providerRunId, costUsd, items.length, datasetPath],
    );
  }

  const result: IngestLeadsResult = { cached, costUsd, items: items.length, accountsCreated: 0, accountsMatched: 0, rejected: 0 };
  for (const item of items) {
    const parsed = leadRecord.safeParse(item);
    if (!parsed.success) {
      result.rejected += 1;
      continue;
    }
    const created = await upsertAccount(deps, parsed.data, sha256(canonical(item)), datasetPath);
    if (created) result.accountsCreated += 1;
    else result.accountsMatched += 1;
  }
  return result;
}

/** Returns true when a new account was created, false when the lead matched an existing one. */
async function upsertAccount(
  deps: IngestLeadsDeps,
  lead: LeadRecord,
  contentHash: string,
  datasetPath: string,
): Promise<boolean> {
  const keys = identityKeys(lead);
  const firstKey = keys[0]!;
  const synthetic = deps.environment === 'demo';
  const client = await deps.db.connect();
  try {
    await client.query('begin');
    // Serialise ingestion so two concurrent runs cannot create the same account twice.
    await client.query('select pg_advisory_xact_lock(727002)');

    // Highest-priority matching key wins: place ID, then domain, then phone.
    const match = await client.query<{ account_id: string }>(
      `select account_id from account_key
       where (kind, value) in (select * from unnest($1::text[], $2::text[]))
       order by array_position(array['place_id', 'domain', 'phone'], kind)
       limit 1`,
      [keys.map((k) => k.kind), keys.map((k) => k.value)],
    );

    let accountId = match.rows[0]?.account_id;
    const created = accountId === undefined;
    if (!accountId) {
      const inserted = await client.query<{ id: string }>(
        'insert into account (display_name, arm, synthetic) values ($1, $2, $3) returning id',
        [lead.title, assignArm(firstKey), synthetic],
      );
      accountId = inserted.rows[0]!.id;
    }

    const source = await client.query<{ id: string }>(
      `insert into source (kind, account_id, external_id, content_hash, occurred_at, raw_path, synthetic)
       values ('lead_record', $1, $2, $3, $4, $5, $6)
       on conflict (content_hash) do update set content_hash = excluded.content_hash
       returning id`,
      [accountId, lead.placeId, contentHash, deps.clock.now(), datasetPath, synthetic],
    );

    for (const key of keys) {
      await client.query(
        `insert into account_key (account_id, kind, value, source_id) values ($1, $2, $3, $4)
         on conflict (kind, value) do nothing`,
        [accountId, key.kind, key.value, source.rows[0]!.id],
      );
    }
    await client.query('commit');
    return created;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}
