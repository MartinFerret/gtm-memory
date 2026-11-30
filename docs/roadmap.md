# Roadmap after v0.1

Each step is sliced into tickets when it starts, and ships with its ADRs, evals and doc updates.

| Step | Content | Stories | Needs |
|---|---|---|---|
| 2. Ready for real data | Erasure command and its "nothing remains" test; opposition list and the "erased then scraped again is never imported" test; do-not-contact; `real` environment on Ollama; real Apify runs with cache, cost ledger and monthly cap; Apify contract test; the first writes to the agency's HubSpot account, behind the safeguards below; holdout observation. No real lead is ingested before this step is done. | 3, 4, 25, 26, 26b | v0.1 |
| 3. More sources | Gmail read-only and reply detection; transcript import with speakers; dictated recap with local Whisper; diarization prototype; PDF and notes; CRM state read with authority, change source and write-log check. | 6, 8, 9, 10 | step 2 |
| 4. Memory depth | Search over memory, its approach chosen on measurements; staleness by fact type; merge and unmerge with a model for conflicts; "as known on date T" view. | 16, 17, 19, 23, 24 | v0.1 |
| 5. Decision | Update-deal-after-call workflow; account advisor; suggested email to copy; HubSpot remote MCP prototype compared with in-house read tools. | 28, 29, 36 | steps 3, 4 |
| 6. MCP server | Account brief, memory search, pending proposals, propose action; concise and detailed modes; corrective errors; no approval. | 47, 48, 49, 50 | step 4 |
| 7. Measurement | Real 7 and 30 day checks; opens as debug only; cumulative dashboard; autonomy setting and eligibility report. | 38, 39, 42, 44 | steps 2, 3 |
| 8. UI | Approval queue, account memory with history, results and holdout, built with the design skills. | all UI stories, polished | steps 5, 7 |

## Step 2: writing to the real HubSpot account

v0.1 runs on a simulated CRM. There is one HubSpot account, the agency's own, and no test account: the demo never talks to HubSpot and nothing synthetic is ever written to it (ADR 0019). The HubSpot adapter's write paths have never run. Tracked in [#4](https://github.com/MartinFerret/gtm-memory/issues/4). Before the first real write:

- **Attach before create.** Look a company up by domain and by name before creating it, and propose "attach to the existing record" instead of "create" when one is found. Today the adapter only looks up its own `gtm_account_id`, so a company entered by hand would be duplicated.
- **A cap of 5 writes a day** in the real environment.
- **No schema scope on the token.** The `gtm_account_id` property (companies and deals) and the note marker are created by hand in HubSpot, and `crm.schemas.*` is removed from the service key.
- **An archive script** that lists everything carrying `gtm_account_id`, dry run by default.
- **A dedicated pipeline stage** for deals created here, so they stay out of the existing forecast.
- **The account's HubSpot workflows are checked** for anything that fires when a company or a deal is created.
- **The first write is one real prospect**, checked by hand in HubSpot before a second one.

Already in place: the real environment asks for a second confirmation before each write, refuses any account flagged synthetic, and refuses to start on any HubSpot account but the pinned standard one.
