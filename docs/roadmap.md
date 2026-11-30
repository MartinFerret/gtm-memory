# Roadmap after v0.1

Each step is sliced into issues when it starts, and ships with its ADRs, evals and doc updates.

| Step | Content | Stories | Needs | Issue |
|---|---|---|---|---|
| 2. Ready for real data | Erasure command and its "nothing remains" test; opposition list and the "erased then scraped again is never imported" test; do-not-contact; `real` environment on Ollama; real Apify runs with cache, cost ledger and monthly cap; Apify contract test; a way to add a call note outside the demo; the first writes to the agency's HubSpot account, behind the safeguards below; holdout observation. No real lead is ingested before this step is done. | 3, 4, 25, 26, 26b | v0.1 | [#6](https://github.com/MartinFerret/gtm-memory/issues/6), [#4](https://github.com/MartinFerret/gtm-memory/issues/4) |
| 3. More sources | Gmail read-only and reply detection; dictated recap with local Whisper; diarization prototype; PDF and notes; CRM state read with authority, change source and write-log check. | 6, 8, 9, 10 | step 2 | [#7](https://github.com/MartinFerret/gtm-memory/issues/7) |
| 4. Memory depth | Search over memory, its approach chosen on measurements; staleness by fact type; merge and unmerge with a model for conflicts; "as known on date T" view; conflicts shown on screen; model fallback for dates the rules cannot resolve. | 16, 17, 19, 23, 24, the screen half of 21 | v0.1 | [#8](https://github.com/MartinFerret/gtm-memory/issues/8) |
| 5. Decision | Update-deal-after-call workflow; account advisor; suggested email to copy; other action types; HubSpot remote MCP prototype compared with in-house read tools. | 28, 29, 36 | steps 3, 4 | [#9](https://github.com/MartinFerret/gtm-memory/issues/9) |
| 6. MCP server | Account brief, memory search, pending proposals, propose action; concise and detailed modes; corrective errors; no approval. | 47, 48, 49, 50 | step 4 | [#10](https://github.com/MartinFerret/gtm-memory/issues/10) |
| 7. Measurement | Real 7 and 30 day checks; opens as debug only; cumulative dashboard; autonomy setting and eligibility report. | 38, 39, 42, 44, the real half of 41 | steps 2, 3 | [#11](https://github.com/MartinFerret/gtm-memory/issues/11) |
| Evals | Action evals with pass^3; one trace across the loop; 40 extraction cases and 30 memory cases, each threshold set before its first run (ADR 0022). | 54, and 52, 53 at full size | v0.1 | [#12](https://github.com/MartinFerret/gtm-memory/issues/12), [#13](https://github.com/MartinFerret/gtm-memory/issues/13) |

Everything in this table is planned and not built. What is built is listed in `docs/v0.1.md`, story by story, with its code and its test.

The interface was step 8 of this roadmap. It was built in v0.1 instead: approvals, accounts and one account's memory, results, evals. Screens for planned capabilities come with their step.

Known errors of the current version, open and not fixed: [#2](https://github.com/MartinFerret/gtm-memory/issues/2) (a budget ceiling read as a status), [#3](https://github.com/MartinFerret/gtm-memory/issues/3) (a later next step that does not replace the one before it).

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
