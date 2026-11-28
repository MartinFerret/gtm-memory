import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type pg from 'pg';
import { z } from 'zod';
import type { Environment } from '../environment.ts';
import type { Candidate } from '../extraction/candidate.ts';
import { assignArm, identityKeys } from '../memory/identity.ts';
import { updateMemory } from '../memory/update-memory.ts';
import type { Clock } from '../ports/clock.ts';
import type { LeadScrapeInput, LeadSource } from '../ports/lead-source.ts';
import type { StructuredModel } from '../ports/model.ts';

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
  /** Asked only when a lead record contradicts a free-text fact already in memory. */
  model: StructuredModel;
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
    const upserted = await upsertAccount(deps, parsed.data, sha256(canonical(item)), datasetPath);
    if (upserted.created) result.accountsCreated += 1;
    else result.accountsMatched += 1;
    // A record seen for the first time brings what Google Maps says about the business.
    if (upserted.newSource) {
      await updateMemory(deps, {
        accountId: upserted.accountId,
        sourceId: upserted.sourceId,
        sourceDate: deps.clock.now().toISOString().slice(0, 10),
        authority: 'third_party_data',
        candidates: factsFromLead(parsed.data),
      });
    }
  }
  return result;
}

/** What a lead record states as structured data. No model is involved: these are not extractions. */
function factsFromLead(lead: LeadRecord): Candidate[] {
  const stated = (attribute: string, value: Candidate['value'], text: string): Candidate => ({
    type: 'icp_attribute', attribute, value, valueText: text,
    segmentOrdinal: -1, quote: '', quoteStart: 0, quoteEnd: 0, speakerRole: 'unknown', speakerLabel: null, confidence: 1,
  });
  const hasWebsite = identityKeys(lead).some((k) => k.kind === 'domain');
  const facts = [stated('has_website', { text: hasWebsite ? 'Has a website' : 'No website', present: hasWebsite }, hasWebsite ? 'Has a website' : 'No website')];
  if (lead.categoryName) facts.push(stated('sector', { text: lead.categoryName }, lead.categoryName));
  if (lead.city) facts.push(stated('location', { text: lead.city }, lead.city));
  return facts;
}

async function upsertAccount(
  deps: IngestLeadsDeps,
  lead: LeadRecord,
  contentHash: string,
  datasetPath: string,
): Promise<{ accountId: string; sourceId: string; created: boolean; newSource: boolean }> {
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

    const inserted = await client.query<{ id: string }>(
      `insert into source (kind, account_id, external_id, content_hash, occurred_at, raw_path, synthetic)
       values ('lead_record', $1, $2, $3, $4, $5, $6)
       on conflict (content_hash) do nothing returning id`,
      [accountId, lead.placeId, contentHash, deps.clock.now(), datasetPath, synthetic],
    );
    const newSource = inserted.rows[0] !== undefined;
    const sourceId =
      inserted.rows[0]?.id ??
      (await client.query<{ id: string }>('select id from source where content_hash = $1', [contentHash])).rows[0]!.id;

    for (const key of keys) {
      await client.query(
        `insert into account_key (account_id, kind, value, source_id) values ($1, $2, $3, $4)
         on conflict (kind, value) do nothing`,
        [accountId, key.kind, key.value, sourceId],
      );
    }
    await client.query('commit');
    return { accountId, sourceId, created, newSource };
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}
