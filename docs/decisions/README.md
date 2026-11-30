# Decisions

Status on 2026-11-28: directions accepted by the operator. An ADR file is written in the ticket that makes or tests the decision. Each follows the same outline: context, options, decision, consequences, how we would know we were wrong. An ADR that relies on an external fact cites the link that proves it.

## List

| # | Decision | Direction | External evidence | How we would know we were wrong |
|---|---|---|---|---|
| 0001 | Postgres or graph database | Postgres only, one database | [Graphiti requires Neo4j, FalkorDB or Neptune](https://github.com/getzep/graphiti) | Real questions needing several hops fail the memory evals, or need recursive SQL nobody can maintain |
| 0002 | Bi-temporal immutable facts or overwrite | Bi-temporal, immutable rows | [Graphiti edge model](https://arxiv.org/html/2501.13956) | "As known on date T" is never used in six months of real use |
| 0003 | Authority between sources | CRM human field > human note > third-party data > model extraction; a CRM value matching our write log is a system echo, whatever HubSpot labels it | Graphiti: ["consistently prioritizes new information"](https://arxiv.org/html/2501.13956) | The operator keeps overriding conflicts in favour of the lower source |
| 0004 | Explicit update step or add-only | Decided by eval; both prototyped | [Mem0 v3: "Single-pass ADD-only"](https://docs.mem0.ai/migration/oss-v2-to-v3), [Mem0 paper](https://arxiv.org/html/2504.19413) | Add-only with resolution at read time scores as well on contradiction and change-over-time cases, at lower cost |
| 0005 | Company identity | Key cascade place ID, domain, phone; model only on conflict; reversible merges | none | Merge reverts exceed a few percent of merges, or duplicates survive in real data |
| 0006 | Workflow or agent, task by task | Fixed workflows; one agent for the open question | none | A workflow grows branches for cases only a model can sort, or the agent is only ever asked the same two questions |
| 0007 | HubSpot: MCP or API | REST with a private app for every write; remote MCP prototyped for reads | [Remote MCP server GA](https://developers.hubspot.com/changelog/remote-hubspot-mcp-server-is-now-generally-available), [OAuth and tool-derived scopes](https://developers.hubspot.com/docs/apps/developer-platform/build-apps/integrate-with-the-remote-hubspot-mcp-server) | The MCP server gains selectable scopes and an approval layer, or the advisor answers better with it than with our read tools |
| 0008 | Framework or direct calls | AI SDK 7 alone, `Output.object`; no Mastra, no LangGraph.js | [Structured data in AI SDK](https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data), [v6 migration](https://ai-sdk.dev/docs/migration-guides/migration-guide-6-0) | We rebuild suspend and resume, or a checkpointer, by hand |
| 0009 | Postgres job queue or durable workflow engine | pg-boss as an hourly scheduler; due dates in our own table | [pg-boss](https://github.com/timgit/pg-boss) | Workflows need multi-step durable state across days, or more than one worker machine |
| 0010 | Eval tool | Vitest with in-house scorers | [Evalite archived](https://github.com/mattpocock/evalite) | Scorer and report code outgrows the evals themselves |
| 0011 | Trace tool, and trace ID in the CRM | Phoenix, one container; ID in the note body, mapping in Postgres | [Phoenix, Elastic License 2.0](https://github.com/Arize-ai/phoenix), [Langfuse compose](https://langfuse.com/self-hosting/deployment/docker-compose), [GenAI conventions status](https://opentelemetry.io/docs/specs/semconv/gen-ai/gen-ai-spans/) | The licence blocks a use we need, or the GenAI conventions break at stabilisation |
| 0012 | Where model calls run | Groq for synthetic data, Ollama for real data | [Groq data handling](https://console.groq.com/docs/your-data), [Groq rate limits](https://console.groq.com/docs/rate-limits), [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs) | The local model scores clearly below the cloud one on the same evals |
| 0013 | Erasure next to "never delete" | Separate audited command. The only data kept is an opposition list of salted hashes (domain, email), used solely to never import or contact again; justification: honouring a refusal to be prospected | none | An erasure test finds a leftover, an erased lead is re-imported, or the opposition table gains a second use |
| 0014 | Evals in CI: live or replayed | Replayed in CI; live at night within the Groq budget | [Groq rate limits](https://console.groq.com/docs/rate-limits) | A model regression reaches real use before the nightly run sees it |
| 0015 | Gmail scopes | Read-only in V1; suggested emails are copied by hand | [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes) | Copying by hand is skipped often enough to distort outcome measurement |
| 0016 | UI framework | Angular; the author's speciality | none | We need server rendering or public pages, or a streaming chat UI where the React-first AI SDK UI hooks would save real work: then Next.js |
| 0017 | Relative dates in French | chrono-node with a pre-normaliser; model fallback under threshold | [chrono-node](https://github.com/wanasit/chrono) | Date cases stay under threshold after the normaliser |
| 0018 | Holdout design | Permanent, 20 %, hash-assigned, intention to treat, counts only under a minimum sample | [BCG on incrementality](https://web-assets.bcg.com/pdf-src/prod-live/measuring-incrementality-in-next-best-action-programs.pdf) | The operator's behaviour on holdout accounts visibly changes because they know the arm |
| 0019 | Separating demo and real | Two databases; the demo's CRM is always simulated, only the real environment talks to HubSpot (one pinned standard account); nothing synthetic is written to the real CRM | [HubSpot account types](https://developers.hubspot.com/docs/getting-started/account-types) | Any synthetic row is found in the real database or CRM, or the first real writes differ from the simulated CRM |
| 0020 | Autonomy per action type | Approval required by default; the system reports eligibility, the operator switches | none | An automatic action type produces a failed verification or an operator revert |
| 0021 | Keeping fakes honest | Contract tests run the same assertions against each fake and the real service, on demand and weekly | none | A bug reaches real use that the fake could not reproduce |
| 0022 | Eval thresholds, and the source of the Evals screen | Current thresholds kept as a regression gate and marked as set after the fact; never lowered to pass; set before any new set of cases is scored; the screen reads one static file made at build time | none | A threshold is lowered in a commit that makes CI green, or a new set gets its threshold after its first run |

## Related documents

Written as the work proceeds, starting in step 1:

- `docs/build-vs-buy.md`: every component as buy, open source or build. We buy the commonplace (scraping, transcription, parsing) and build what differentiates (memory model, decision rule, evals).
- `docs/discarded.md`: ideas prototyped then dropped, with evidence. First candidates: the losing variant of ADR 0004, local diarization, the HubSpot MCP server for reads, chrono-node alone.
- `docs/feedback-log.md`: dated notes from real use and what they changed.
- `docs/postmortems/`: each notable failure, its cause, the eval case added.
- `docs/metrics.md`: what is measured, why, results from actual runs only, and the stated limits of the holdout.
- `docs/v0.1.md`, `docs/roadmap.md`, `docs/tooling.md`, `docs/public-release-checklist.md`.
