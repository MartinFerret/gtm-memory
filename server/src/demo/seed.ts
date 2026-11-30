import { readFile } from 'node:fs/promises';
import type pg from 'pg';
import { qualifyLead } from '../decision/qualify-lead.ts';
import { assertSyntheticOnly, type Environment } from '../environment.ts';
import { EXTRACTION_PROMPT_VERSION, extractFacts } from '../extraction/extract-facts.ts';
import { recordFirstOutbound, runDueOutcomeChecks } from '../measurement/outcomes.ts';
import { updateMemory } from '../memory/update-memory.ts';
import { fixedClock, type Clock } from '../ports/clock.ts';
import type { Crm } from '../ports/crm.ts';
import { fakeLeadSource } from '../ports/lead-source.ts';
import type { StructuredModel } from '../ports/model.ts';
import { demoObserver } from '../ports/outcome-observer.ts';

export const demoFixtures = new URL('../../fixtures/demo/', import.meta.url);

/** The synthetic call notes, in the order they happened. */
export const demoCalls = ['call-boulangerie-durand.txt', 'call-boulangerie-durand-2.txt'];

export interface DemoDeps {
  db: pg.Pool;
  crm: Crm;
  clock: Clock;
  environment: Environment;
  model: StructuredModel;
  dataDir: string;
}

/**
 * Plays the first half of the loop on synthetic data, through the real workflows: cached
 * leads become accounts, a call note becomes proven facts, memory is updated, and the
 * qualified lead gets proposals that wait for a human. Running it again changes nothing.
 */
export async function seedDemo(deps: DemoDeps): Promise<{ accounts: number; facts: number; proposals: number }> {
  assertSyntheticOnly(deps.environment, 'demo seed');

  await deps.db.query(
    `insert into approach (segment, angle, channel, applies_to)
     values ('Boulangerie sans site', 'Horaires introuvables en ligne', 'email', '{"sectorIncludes": ["boulangerie"], "hasWebsite": false}')
     on conflict (segment, angle, channel) do nothing`,
  );

  const leads = JSON.parse(await readFile(new URL('leads.json', demoFixtures), 'utf8')) as DemoLeads;
  await ingestLeadsOnce(deps, leads);

  // Two calls with the same prospect, two weeks apart: the second one changes what the first one said.
  for (const file of demoCalls) {
    const note = await readFile(new URL(file, demoFixtures), 'utf8');
    const date = /^date: (\S+)/m.exec(note)?.[1];
    const known = await deps.db.query(`select 1 from source where kind = 'call_transcript' and occurred_at::date = $1::date`, [date]);
    if (known.rowCount !== 0) continue;
    const extraction = await extractFacts(deps, { kind: 'call_transcript', raw: note });
    await updateMemory(deps, {
      accountId: extraction.accountId, sourceId: extraction.sourceId, sourceDate: extraction.sourceDate,
      authority: 'model_extraction', candidates: extraction.candidates, model: extraction.model, promptVersion: EXTRACTION_PROMPT_VERSION,
    });
  }

  const treated = await deps.db.query<{ id: string }>(`select id from account where arm = 'treatment' order by created_at, id`);
  for (const { id } of treated.rows) await qualifyLead(deps, { accountId: id });

  const count = async (table: string) => Number((await deps.db.query(`select count(*) from ${table}`)).rows[0].count);
  return { accounts: await count('account'), facts: await count('fact where superseded_at is null'), proposals: await count('proposal') };
}

interface DemoLeads {
  /** When the synthetic scrape is said to have happened. */
  scrapedAt: string;
  actor: string;
  input: Record<string, unknown>;
  costUsd: string;
  items: unknown[];
}

async function ingestLeadsOnce(deps: DemoDeps, leads: DemoLeads) {
  const { ingestLeads } = await import('../sources/ingest-leads.ts');
  // The scrape has its own date, like the call has. Dating it "today" would put today's date into
  // the facts, then into the memory-update prompt, and the recorded answers would stop matching
  // the day after they were recorded.
  await ingestLeads(
    { ...deps, clock: fixedClock(leads.scrapedAt), leadSource: fakeLeadSource({ costUsd: leads.costUsd, items: leads.items, providerRunId: 'synthetic-demo-run' }) },
    { actor: leads.actor, input: leads.input },
  );
}

/**
 * Plays the second half: pretends every account was first contacted a week ago, then
 * measures. Outcomes are drawn from a hash, not observed, and are marked simulated everywhere.
 */
export async function simulateWeek(deps: Pick<DemoDeps, 'db' | 'clock' | 'environment'>): Promise<{ measured: number }> {
  assertSyntheticOnly(deps.environment, 'demo outcome simulation');
  const weekAgo = new Date(deps.clock.now().getTime() - 7 * 86_400_000);
  const accounts = await deps.db.query<{ id: string }>('select id from account where first_outbound_at is null');
  for (const { id } of accounts.rows) await recordFirstOutbound(deps, { accountId: id, at: weekAgo });
  return runDueOutcomeChecks({ ...deps, observer: demoObserver() });
}
