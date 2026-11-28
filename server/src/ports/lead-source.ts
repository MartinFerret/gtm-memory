/** A lead scrape, as the provider returns it. Items are validated by the ingestion workflow. */
export interface LeadScrapeResult {
  providerRunId: string;
  /** What the provider says the run cost, as a decimal string. Never rounded by us. */
  costUsd: string;
  items: unknown[];
}

export interface LeadScrapeInput {
  /** Provider actor, e.g. "compass/crawler-google-places". */
  actor: string;
  /** Actor input: search terms, location, limits. */
  input: Record<string, unknown>;
}

/** Port to the lead provider (Apify). Every call costs credit: the workflow caches by input. */
export interface LeadSource {
  scrape(request: LeadScrapeInput): Promise<LeadScrapeResult>;
}

/** In-memory lead source for tests and the demo. Counts calls so tests can prove the cache works. */
export function fakeLeadSource(result: Omit<LeadScrapeResult, 'providerRunId'> & { providerRunId?: string }) {
  let calls = 0;
  return {
    get calls() {
      return calls;
    },
    async scrape(): Promise<LeadScrapeResult> {
      calls += 1;
      return { providerRunId: result.providerRunId ?? `fake-run-${calls}`, ...result };
    },
  };
}
