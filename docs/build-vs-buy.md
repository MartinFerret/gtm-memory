# Build, buy or open source

Rule: buy the commonplace, build what differentiates. "Buy" includes free tiers; nothing here costs money. A row is added when a component is first used; the rows marked "planned" are choices already made for a component that is not built yet.

| Component | Choice | What | Why |
|---|---|---|---|
| Database | Open source | Postgres 17 | One store for memory, jobs, approvals and audit. ADR 0001. |
| Migrations | Build | About 40 lines: forward-only SQL files, applied at start | The schema is the product; the SQL should be readable as written. No reset command exists to misuse. |
| Database access | Open source | `pg`, plain SQL | Bi-temporal queries are SQL-heavy. A query builder would hide the part reviewers want to see. |
| HTTP server | Open source | Hono | Small, typed, and the MCP SDK ships a Hono adapter for later. |
| UI framework | Open source | Angular | ADR 0016. |
| Trace viewer | Free, source-available | Phoenix (Elastic License 2.0) | ADR 0011. |
| Trace SDK | Open source | OpenTelemetry JS | Standard wire format; the viewer stays replaceable. |
| Environment separation | Build | Five guards: three at start-up, one on seeds and evals, one before a CRM write | ADR 0019. Specific to this project's promise. |
| Secret scanning | Open source | gitleaks, pre-commit and CI | Commonplace, and better maintained than anything we would write. |
| Tests | Open source | Vitest | Also the eval runner (ADR 0010, written with the first evals). |
| Lead scraping | Buy (free tier), planned | Apify Google Maps scraper, behind a port | Commonplace. We build only the cache and the cost ledger around it. v0.1 has the port, the cache table and a synthetic dataset in the scraper's shape; no Apify adapter exists and no real scrape has run (roadmap step 2). |
| Domain and phone parsing | Open source | `tldts`, `libphonenumber-js` | The public suffix list and phone plans are not ours to maintain. |
| Company identity and arm assignment | Build | Key cascade, shared-domain list, hash-based arm | ADRs 0005 and 0018. The rules come from this project's own leads. |
| Model access | Open source | Vercel AI SDK 7, behind our own port | ADR 0008. |
| Models | Buy (free tier); open source planned | Groq for synthetic data. Ollama for real data is planned (roadmap step 2): there is no Ollama adapter yet | ADR 0012. |
| Date parsing | Open source, plus a small build | chrono-node and a French pre-normaliser | ADR 0017. The library alone failed 6 of 6 common expressions. |
| Call-note format and segmentation | Build | A header and one segment per speaker turn | Small, and the proof check depends on exact character positions. |
| Proof check | Build | A quote must be an exact substring of its segment | The core guarantee of the memory. Nothing to buy. |
| Evals | Build, on Vitest | Deterministic scorers, replay of recorded answers, token budget | ADRs 0010 and 0014. |
| Memory model | Build | Bi-temporal immutable facts, authority rank, recorded update decisions | ADRs 0002, 0003, 0004. This is what the project is for. Graphiti and Mem0 were studied; neither offers authority or a recorded reason on Postgres in TypeScript. |
| Decision rule | Build | The qualification workflow and its recorded reasons for not proposing | ADR 0006. |
| Proposals, citations, audit log | Build | Postgres tables; the database itself refuses a proposal for a holdout account | The approval gate is the product's promise. |
| Scheduler | Open source | pg-boss, one hourly sweep | ADR 0009. Due dates stay in our own table. |
| Write verification | Open source (the author's own) | `@mferret/done-gate` | "Written" is a claim until the CRM is read back. |
| CRM | Buy (free tier) | HubSpot, behind a port with a contract suite | We act in the existing tool and rebuild none of it. An in-memory CRM runs the demo, always (ADR 0019). The adapter is written; its write paths have never run against HubSpot (ADR 0007). |
| Outcome measurement | Build | Checks at 7 and 30 days for both arms, evidence written back as facts, a scoreboard of counts | ADR 0018. The part nobody ships in open source. In v0.1 the outcomes are simulated: no mailbox is read yet. |
| UI screens | Build, on Angular | Approvals, accounts and one account's memory, results, evals | ADR 0016. |
