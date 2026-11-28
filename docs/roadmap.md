# Roadmap after v0.1

Each step is sliced into tickets when it starts, and ships with its ADRs, evals and doc updates.

| Step | Content | Stories | Needs |
|---|---|---|---|
| 2. Ready for real data | Erasure command and its "nothing remains" test; opposition list and the "erased then scraped again is never imported" test; do-not-contact; `real` environment on Ollama; real Apify runs with cache, cost ledger and monthly cap; Apify contract test; the agency's HubSpot account; holdout observation. No real lead is ingested before this step is done. | 3, 4, 25, 26, 26b | v0.1 |
| 3. More sources | Gmail read-only and reply detection; transcript import with speakers; dictated recap with local Whisper; diarization prototype; PDF and notes; CRM state read with authority, change source and write-log check. | 6, 8, 9, 10 | step 2 |
| 4. Memory depth | Hybrid search with rank fusion; staleness by fact type; merge and unmerge with a model for conflicts; "as known on date T" view; reranker measured, added only if needed. | 16, 17, 19, 23, 24 | v0.1 |
| 5. Decision | Update-deal-after-call workflow; account advisor; suggested email to copy; HubSpot remote MCP prototype compared with in-house read tools. | 28, 29, 36 | steps 3, 4 |
| 6. MCP server | Account brief, memory search, pending proposals, propose action; concise and detailed modes; corrective errors; no approval. | 47, 48, 49, 50 | step 4 |
| 7. Measurement | Real 7 and 30 day checks; opens as debug only; cumulative dashboard; autonomy setting and eligibility report. | 38, 39, 42, 44 | steps 2, 3 |
| 8. UI | Approval queue, account memory with history, results and holdout, built with the design skills. | all UI stories, polished | steps 5, 7 |
