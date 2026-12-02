# gtm-memory: spec

Status: accepted by the operator on 2026-11-28. The first public release is scoped in `docs/v0.1.md`; everything else is in `docs/roadmap.md`.

**This document describes the whole design, not what is built.** Reread against the code on 2026-11-30:

- Each user story below ends with its status: **built** (code and test listed in `docs/v0.1.md`), **built in part**, or **planned** with its issue.
- Each part of "Implementation Decisions" opens with a line that says what is built in v0.1 and what is planned.
- 30 stories are built, 2 in part, 26 planned.

## Problem Statement

A small sales team's context is scattered across the CRM, calls, emails, documents and people's heads. Nobody can answer five questions from one place: who we sell to, why they buy, what matters now, what we tried, what worked.

AI sales tools made this worse in two ways. They act on stale or invented context, and they report activity (emails sent, opens) instead of business results, so nobody knows whether they help.

The first user is the author, prospecting for a small web agency: about 20 leads a month, sourced from Google Maps, mostly very small businesses, many without a website.

## Solution

One loop, small enough to read end to end:

```
sources -> extraction -> shared memory -> decision -> execution in existing tools -> outcome measurement -> back into memory
```

- **Extraction** turns calls, notes, emails and documents into typed facts (v0.1: call notes and lead records). Each fact carries its source, the exact quote, who said it, when, and a confidence.
- **Memory** is one Postgres database. Facts are bi-temporal and never overwritten. A lower-authority source never replaces a higher one. Every change records its reason.
- **Decision** is fixed workflows by default, and one agent for the open question "what should we do with this account?" (the agent is planned, [#9](https://github.com/MartinFerret/gtm-memory/issues/9)). Every proposal cites the facts and past outcomes behind it.
- **Execution** writes to the existing CRM (HubSpot) only after a human approves a before/after preview, then reads the CRM back to verify the write. v0.1 writes to a simulated CRM; HubSpot is planned ([#4](https://github.com/MartinFerret/gtm-memory/issues/4)).
- **Measurement** compares bottom-of-funnel results against a permanent holdout group, and writes each result back into memory as evidence for or against the approach used. In v0.1 the outcomes are simulated; observing real ones is planned ([#11](https://github.com/MartinFerret/gtm-memory/issues/11)).

What is not available elsewhere in open source, to our knowledge on 2026-11-28: the closed loop measured against a permanent holdout and written back into memory, and an authority rank between sources. Provenance, temporal facts and approval gates each have prior art (see `docs/decisions/README.md`).

The README explains how we measure. It does not claim what works.

## Rules that override everything else

1. Free to run. No paid service, no paid tier.
2. TypeScript for everything we write.
3. The simplest thing that works.
4. Nothing is sent to a prospect and nothing is written to a CRM without explicit human approval.
5. No real prospect data in the public repo. Public data is synthetic and labelled as such.
6. No secret is committed or printed.

## User Stories

Actors: **operator** (the human who prospects), **assistant** (any MCP client), **reviewer** (someone reading the repo to judge the engineering).

### Sources

1. As an operator, I want to import leads from a Google Maps scrape, so that I do not retype them. **Built**, from a dataset in the scraper's shape. Running the real scraper is planned ([#6](https://github.com/MartinFerret/gtm-memory/issues/6)).
2. As an operator, I want an identical scrape never to run twice, so that I do not spend credit for data I already have. **Built.**
3. As an operator, I want to see the credit consumed this month and by each run, so that I stay inside the free allowance. **Planned** ([#6](https://github.com/MartinFerret/gtm-memory/issues/6)). The cost of each run is already stored.
4. As an operator, I want a scrape refused when it would exceed the monthly cap, so that the free plan is never blocked mid-month. **Planned** ([#6](https://github.com/MartinFerret/gtm-memory/issues/6)).
5. As an operator, I want to drop a call note or transcript file into the system, so that what was said becomes usable. **Built** as an ingestion step used by the demo and the evals. A way for the operator to add a note is planned ([#6](https://github.com/MartinFerret/gtm-memory/issues/6)).
6. As an operator, I want to dictate a recap after a call and have it transcribed locally, so that no prospect is recorded without consent. **Planned** ([#7](https://github.com/MartinFerret/gtm-memory/issues/7)).
7. As an operator, I want each sentence of an imported transcript attributed to a speaker, so that an objection is never mistaken for my own words. **Built.**
8. As an operator, I want my email threads with a prospect read (read-only), so that replies are detected without my input. **Planned** ([#7](https://github.com/MartinFerret/gtm-memory/issues/7)).
9. As an operator, I want PDFs and notes parsed, so that quotes and briefs feed the memory. **Planned** ([#7](https://github.com/MartinFerret/gtm-memory/issues/7)).
10. As an operator, I want CRM fields read through the API as they are, so that no model rewrites what a human entered. **Planned** ([#7](https://github.com/MartinFerret/gtm-memory/issues/7)).

### Extraction

11. As an operator, I want typed facts (ideal customer attribute, objection, buying reason, decision maker, budget, next step, status), so that I can filter and compare accounts. **Built.**
12. As an operator, I want every fact to show its exact quote and source, so that I can check it in ten seconds. **Built.**
13. As an operator, I want a fact rejected when its quote is not found verbatim in the source, so that invented facts never enter memory. **Built.**
14. As an operator, I want "next Tuesday" resolved against the date of the call, not today's date, so that next steps land on the right day. **Built.**
15. As an operator, I want a confidence on each fact, so that weak facts are treated as questions to confirm. **Built.**
16. As an operator, I want two records of the same business merged, so that its history is in one place. **Planned** ([#8](https://github.com/MartinFerret/gtm-memory/issues/8)). Records that share a key already join one account at ingestion.
17. As an operator, I want every merge to show its reason and be reversible, so that a wrong merge costs one click. **Planned** ([#8](https://github.com/MartinFerret/gtm-memory/issues/8)).

### Memory

18. As an operator, I want a contradicted fact kept and marked as no longer valid, so that I can see what we believed and when. **Built.**
19. As an operator, I want to see an account as it was known on a past date, so that I can understand an old decision. **Planned** ([#8](https://github.com/MartinFerret/gtm-memory/issues/8)). The memory already answers the question; there is no screen.
20. As an operator, I want a model's extraction never to replace something I typed in the CRM, so that my corrections stick. **Built.**
21. As an operator, I want to be told when a call contradicts a CRM field, so that I can decide which is right. **Built in part**: the conflict is recorded. Showing it is planned ([#8](https://github.com/MartinFerret/gtm-memory/issues/8)).
22. As an operator, I want each memory change to record what was compared and why it was added, completed, invalidated or ignored, so that I can audit the memory. **Built.**
23. As an operator, I want an old budget flagged as stale while a business sector is not, so that I reconfirm only what ages. **Planned** ([#8](https://github.com/MartinFerret/gtm-memory/issues/8)).
24. As an operator, I want to search memory by meaning and by exact words, so that I find "the bakery that mentioned its niece does the website". **Planned** ([#8](https://github.com/MartinFerret/gtm-memory/issues/8)).
25. As an operator, I want to mark a person or business "do not contact", so that no proposal is ever made for them again. **Planned** ([#6](https://github.com/MartinFerret/gtm-memory/issues/6)).
26. As an operator, I want one command that erases everything about a person and proves nothing remains, so that I can honour an erasure request. **Planned** ([#6](https://github.com/MartinFerret/gtm-memory/issues/6)).
26b. As an operator, I want an erased lead never imported again by a later scrape, so that a refusal to be prospected is respected for good. **Planned** ([#6](https://github.com/MartinFerret/gtm-memory/issues/6)).

### Decision

27. As an operator, I want a new lead qualified by a fixed workflow, so that the same lead always gets the same treatment. **Built.**
28. As an operator, I want the deal updated after a call by a fixed workflow, so that next step, stage and note are proposed together. **Planned** ([#9](https://github.com/MartinFerret/gtm-memory/issues/9)).
29. As an operator, I want to ask "what should I do with this account?", so that open questions get a reasoned proposal. **Planned** ([#9](https://github.com/MartinFerret/gtm-memory/issues/9)).
30. As an operator, I want every proposal to cite the facts and past outcomes behind it, so that I can disagree with a specific premise. **Built.**
31. As an operator, I want a proposal to name the approach it uses from a short list I define, so that results add up across accounts. **Built.**

### Execution

32. As an operator, I want a preview of each change ("the deal goes from X to Y"), so that I approve a result, not an intention. **Built.**
33. As an operator, I want to approve, edit or reject a proposal, and give a reason when I reject, so that rejections improve the system. **Built.**
34. As an operator, I want an approved action never to run twice, so that a retry cannot create duplicates. **Built.**
35. As an operator, I want the CRM read back after each write, so that "done" means the CRM actually changed. **Built**, against a simulated CRM. HubSpot is planned ([#4](https://github.com/MartinFerret/gtm-memory/issues/4)).
36. As an operator, I want a suggested email shown for me to copy, so that sending is always my own action in my mailbox. **Planned** ([#9](https://github.com/MartinFerret/gtm-memory/issues/9)).
37. As an operator, I want an audit log of every proposal, decision and write, so that I can reconstruct what happened. **Built.**
38. As an operator, I want autonomy set per action type, mandatory approval at first, so that trust is earned action by action. **Planned** ([#11](https://github.com/MartinFerret/gtm-memory/issues/11)). Every action needs approval today.
39. As an operator, I want to be shown when an action type has a clean enough history to consider automating it, so that the switch is my decision, backed by numbers. **Planned** ([#11](https://github.com/MartinFerret/gtm-memory/issues/11)).

### Measurement

40. As an operator, I want a fixed share of leads never touched by the system, so that I have something to compare against. **Built.**
41. As an operator, I want replies, meetings and deal progress measured 7 and 30 days after first contact, so that results are business results. **Built in part**: checks run at 7 and 30 days on simulated outcomes. Observing real ones is planned ([#11](https://github.com/MartinFerret/gtm-memory/issues/11)).
42. As an operator, I want opens shown only as a debugging signal, so that they are never read as success. **Planned** ([#11](https://github.com/MartinFerret/gtm-memory/issues/11)). Opens appear nowhere today.
43. As an operator, I want the dashboard to say when the sample is too small to conclude, so that I am never shown a trend dressed up as proof. **Built.**
44. As an operator, I want results accumulated month after month, so that a small monthly volume eventually says something. **Planned** ([#11](https://github.com/MartinFerret/gtm-memory/issues/11)).
45. As an operator, I want each outcome written back as evidence for or against its approach, so that the next proposal uses it. **Built.**
46. As an operator, I want each CRM activity to carry the identifier of the run that produced it, so that a result can be traced back to a decision. **Built**, on the note left in the simulated CRM.

### Shared access

47. As an assistant, I want to fetch an account brief by company name, so that I do not need internal identifiers. **Planned** ([#10](https://github.com/MartinFerret/gtm-memory/issues/10)).
48. As an assistant, I want concise or detailed answers on request, so that I do not waste context. **Planned** ([#10](https://github.com/MartinFerret/gtm-memory/issues/10)).
49. As an assistant, I want errors that say how to fix the call, so that I recover without a human. **Planned** ([#10](https://github.com/MartinFerret/gtm-memory/issues/10)).
50. As an operator, I want assistants unable to approve actions, so that approval stays human. **Planned** ([#10](https://github.com/MartinFerret/gtm-memory/issues/10)).

### Evals and trust

51. As a reviewer, I want one command to run the whole loop locally on synthetic data, so that I can judge it in five minutes. **Built.**
52. As a reviewer, I want extraction precision and recall per field on annotated cases, so that quality claims are checkable. **Built** on 10 cases. 40 are planned ([#13](https://github.com/MartinFerret/gtm-memory/issues/13)).
53. As a reviewer, I want memory evals for contradiction, change over time and duplicates, so that the hard cases are visible. **Built** on 14 cases, without duplicate companies. 30 are planned ([#13](https://github.com/MartinFerret/gtm-memory/issues/13)).
54. As a reviewer, I want action evals graded on the final CRM state, repeated k times, so that reliability is measured, not asserted. **Planned** ([#12](https://github.com/MartinFerret/gtm-memory/issues/12)). No action eval has been run.
55. As a reviewer, I want every decision recorded with its alternatives and with how we would know it was wrong, so that I can judge the reasoning. **Built.**
56. As a reviewer, I want to see ideas that were prototyped and dropped, with the evidence, so that I know the choices were tested. **Built.**
57. As an operator, I want every real failure to become an eval case, so that it cannot come back silently. **Built.**

## Implementation Decisions

Each decision below has an ADR, listed in `docs/decisions/README.md`. The data model is in `docs/data-model.md`.

### Shape of the system

> **v0.1.** Built: one process for the API, the job worker and the UI; Postgres; Phoenix; one command. The modules exist except the account advisor, retrieval and merges, the mailbox and CRM-read connectors, and the MCP endpoint, all planned ([#7](https://github.com/MartinFerret/gtm-memory/issues/7), [#8](https://github.com/MartinFerret/gtm-memory/issues/8), [#9](https://github.com/MartinFerret/gtm-memory/issues/9), [#10](https://github.com/MartinFerret/gtm-memory/issues/10)). The ports today are model, CRM, lead source and outcome observer, plus the clock; the mailbox port comes with [#7](https://github.com/MartinFerret/gtm-memory/issues/7).

- One Node process serves the API, the MCP endpoint, the job worker and the built UI. One Postgres holds memory, jobs, approvals and audit. One Phoenix container shows traces. A single `docker compose up` starts all three.
- Modules, each with a narrow interface:
  - **sources**: connectors and their caches (lead scrape, files, mailbox, CRM read).
  - **extraction**: source in, fact candidates out.
  - **memory**: fact store, update step, retrieval, identity (dedup and merges).
  - **decision**: fixed workflows and the account advisor.
  - **execution**: proposal lifecycle, CRM writer, verification, audit.
  - **measurement**: arms, outcome checks, evidence, scoreboard.
  - **evals**: datasets, scorers, replay.
  - **api / mcp / web**: the three ways in.
- External systems sit behind four ports: model, CRM, lead source, mailbox. A clock port makes "7 days later" testable.

### Two environments that cannot mix

> **v0.1.** Built and tested: the two environments, the database that remembers its own, the demo that never talks to HubSpot, the pinned account and its type checked in `real`, synthetic accounts refused in `real`, seeds and evals refused in `real` (ADR 0019). Planned: everything else about `real`, including the local model ([#6](https://github.com/MartinFerret/gtm-memory/issues/6)).

- `demo`: synthetic data, a simulated CRM (it never talks to HubSpot, ADR 0019), a cloud model allowed. Used for the demo, evals and CI.
- `real`: the agency's HubSpot, real leads, local model only.
- Each has its own database, data directory and credentials. The real environment's HubSpot account ID is pinned in configuration. The app refuses to start when the token does not match the pinned ID. Evals and seed scripts refuse to run in `real`.

### Sources

> **v0.1.** Built: leads read from a dataset in the scraper's shape, with the run cache and the stored cost; call notes with speaker labels. Planned: the Apify adapter and the monthly cap ([#6](https://github.com/MartinFerret/gtm-memory/issues/6)); CRM state, emails, dictated recaps and documents ([#7](https://github.com/MartinFerret/gtm-memory/issues/7)).

- Leads: Apify Google Maps scraper. A run is keyed by a hash of its normalised input; an identical key returns the cached dataset. Each run stores the cost reported by Apify. A monthly cap below the free allowance blocks new runs. Sized for about 20 leads a month.
- CRM state: read through the HubSpot REST API. Values are copied, never interpreted by a model.
- Emails: Gmail API, read-only scope only. No code path can send or create drafts in V1.
- Calls: imported transcript files with speaker labels, or a dictated recap transcribed locally with Whisper (single speaker). Local diarization is a prototype, kept or discarded on measurement.
- Documents: `unpdf` first; LiteParse for scans and layout. Neither needs Python.

### Extraction

> **v0.1.** Built: structured output against a schema, segments with speakers, the exact-quote check, relative dates by rules, the key cascade for identity. Planned ([#8](https://github.com/MartinFerret/gtm-memory/issues/8)): the model fallback for a date the rules cannot resolve, the model for conflicting keys, merges and their revert.

- Structured output against a Zod schema, through AI SDK 7 `generateText` with `Output.object`. Never a free-text summary.
- A source is split into segments, each with a speaker. The model returns candidates that point to a segment and quote it.
- A deterministic check rejects any candidate whose quote is not an exact substring of its segment.
- Relative dates are resolved against the source date with chrono-node plus a small French pre-normaliser. Known misses ("après-demain", "dans quinze jours", "jeudi en huit") are eval cases. If the result stays under threshold, the model extracts the date with the source date supplied.
- Company identity uses a key cascade: Google `place_id`, then domain of the website or email (free mail providers and social networks excluded), then normalised phone. A model is consulted only when keys conflict. A merge is a pointer with a recorded reason; reverting it clears the pointer.

### Memory

> **v0.1.** Built: immutable bi-temporal facts, the authority rank, the update step with its recorded reason, the comparison with add-only. Planned: the check that our own CRM writes do not come back as human entries ([#7](https://github.com/MartinFerret/gtm-memory/issues/7)); staleness and search ([#8](https://github.com/MartinFerret/gtm-memory/issues/8)); do-not-contact, erasure, the opposition list and the trace rule for `real` ([#6](https://github.com/MartinFerret/gtm-memory/issues/6)).

- Facts are immutable rows with two time axes: `valid_from` / `valid_to` (true in the world) and `recorded_at` / `superseded_at` (known to the system). The only field ever updated on a fact is `superseded_at`, once.
- Authority rank, highest first: CRM field entered by a human, human note, third-party data (such as Google Maps), model extraction, plus measured outcome for evidence. A candidate never invalidates a fact of higher rank; it is recorded as a conflict for the operator.
- Values our own system wrote to the CRM must not come back as "entered by a human". Two checks, either one is enough: HubSpot's change source for the property, and our own write log. A CRM value equal to what we wrote is an echo of a system write and creates no fact, whatever HubSpot labels it.
- Every candidate goes through an update step: retrieve near facts for the same account and type, apply rules first (exact duplicate, authority), then ask a model to choose add / complete / invalidate / ignore for the rest. The operation and its reason are stored, including for ignored candidates.
- Mem0 removed this step from its open-source version in April 2026 in favour of add-only. Both variants are prototyped and compared on the memory evals; the loser is documented in `docs/discarded.md` with its numbers.
- Each fact type has a time to live. A stale fact is not invalidated; reads label it stale and proposals must treat it as "to reconfirm".
- Search over memory arrives with roadmap step 4, where its approach is chosen on measurements. In v0.1 the update step finds near facts by account, type and attribute.
- "Do not contact" keeps the minimum needed to suppress proposals. Erasure is a separate command that removes facts, raw sources, the lead cache and local files for a person or business, asks for confirmation before deleting the CRM records, and logs only that an erasure happened, with counts and no personal data. A test seeds a person everywhere, erases, then searches every store for their identifiers and must find nothing.
- The one thing kept after an erasure is an opposition entry: salted hashes of the domain and the email, in a table with a single use, "never import again, never contact". Ingestion checks it before creating an account. A test erases a lead, scrapes it again, and asserts it is not imported.
- In `real`, traces carry identifiers, timings and token counts, never prompt or output content, so erasure does not depend on the trace store. To debug, the case is replayed with synthetic data.

### Decision

> **v0.1.** Built: the workflows that ingest leads, extract facts, update memory, qualify a lead, execute a proposal and measure an outcome; no proposal for a holdout account or for a prospect who said no; approaches as segment, angle and channel; Groq in `demo`. Planned: the deal update after a call and the account advisor ([#9](https://github.com/MartinFerret/gtm-memory/issues/9)); do-not-contact and Ollama in `real` ([#6](https://github.com/MartinFerret/gtm-memory/issues/6)).

- Fixed workflows: ingest leads, extract facts, update memory, qualify a lead, update a deal after a call, execute a proposal, measure an outcome. Each is a plain function with typed steps.
- One agent, the account advisor, for the open question. Its tools: account brief, memory search, approach scoreboard, CRM state, propose action. It can propose; it cannot execute.
- No workflow or agent produces a proposal for a holdout account or a "do not contact" subject.
- An approach is a triplet segment × angle × channel from an operator-defined list.
- Models: Groq free tier in `demo`; Ollama in `real`. `real` refuses a cloud provider unless a dedicated setting is switched on by the operator.

### Execution

> **v0.1.** Built, against a simulated CRM: two action types (create company, create deal with its note), the proposal with payload, preview, citations and idempotency key, the read-back with `@mferret/done-gate`, the trace identifier on the note, the scheduler on pg-boss. The HubSpot adapter is written and its writes have never run ([#4](https://github.com/MartinFerret/gtm-memory/issues/4)). Planned: the other action types, the suggested email and the MCP prototype ([#9](https://github.com/MartinFerret/gtm-memory/issues/9)); autonomy ([#11](https://github.com/MartinFerret/gtm-memory/issues/11)).

- All CRM writes go through the HubSpot REST API with a service key holding the minimum scopes (ADR 0007; HubSpot no longer lets a legacy private app be created). HubSpot's remote MCP server is prototyped for the advisor's reads only and kept if it beats two or three in-house read tools.
- Action types in V1: create company, create contact, create deal, change deal stage, add note, create task, and "suggested email" which only displays text to copy.
- A proposal stores its payload, a before/after preview computed from the live CRM state, the cited facts and evidence, and an idempotency key. HubSpot has no idempotency keys, so the key is enforced by a unique constraint in Postgres and by upsert on a unique property in HubSpot.
- After a write, `@mferret/done-gate` reads the CRM back and accepts "done" only if the observed state matches the preview. A failed check ends as not done, never as success.
- The trace identifier is written on a line at the bottom of the CRM note; the mapping table in Postgres is the source of truth. Whether a dedicated property can hold it is checked with the first real writes (roadmap step 2).
- Autonomy is a setting per action type and per environment: approval required, or automatic. The system reports eligibility from measured history; only the operator changes the setting. `real` starts and stays at approval required until the operator changes it.
- Jobs, outcome checks and pending approvals live in Postgres through pg-boss.

### Measurement

> **v0.1.** Built: the arm assigned by hash, no proposal and a hidden memory for the holdout, analysis by assigned arm, checks at 7 and 30 days, evidence written back, the scoreboard, counts only under the minimum sample. The first contact and the outcomes are simulated in the demo; observing them, and accumulating over months, is planned ([#7](https://github.com/MartinFerret/gtm-memory/issues/7), [#11](https://github.com/MartinFerret/gtm-memory/issues/11)). The results page does not yet state the 4 accounts a month.

- Each account is assigned to `treatment` or `holdout` at ingestion by a deterministic hash, 20 % holdout. The assignment never changes.
- For holdout accounts the system only observes: no proposals, and their memory is hidden in the UI so the operator prospects as they would without the tool.
- Analysis is by assigned arm (intention to treat). The clock for an account starts at the first outbound contact detected, in either arm. Outcomes at 7 and 30 days: reply, meeting, deal moved forward.
- Each outcome becomes an evidence fact tied to the approach and the proposal's trace. The scoreboard is a SQL view per approach and arm.
- Under a minimum sample the dashboard shows counts only and the sentence "sample too small to conclude". It accumulates across months and never draws a trend line under that threshold. At 20 leads a month the holdout gains about 4 accounts a month; this is stated on the dashboard.
- The operator knows which accounts are holdout. This limitation is written in `docs/metrics.md`.

### Shared access

> **v0.1.** Built: the Angular UI, with four screens (approvals, accounts and one account's memory, results, evals). Planned: the MCP server ([#10](https://github.com/MartinFerret/gtm-memory/issues/10)).

- UI in Angular. Screens: approval queue with previews, account memory with sources and history, results with the holdout.
- MCP server on the official TypeScript SDK v2, Streamable HTTP, bearer token. Few tools, each a whole task, addressed by readable names, with a concise or detailed response mode and corrective error messages. Read and propose only; approval is not exposed.

### Observability

> **v0.1.** Built: spans exported to Phoenix, and the execution trace identifier stored and written on the CRM note. Not checked: one identifier followed from extraction to outcome ([#12](https://github.com/MartinFerret/gtm-memory/issues/12)).

- OpenTelemetry spans following the GenAI conventions (status "Development" upstream), emitted by AI SDK 7 and viewed in Phoenix. Phoenix is under Elastic License 2.0, not an OSI licence; this is stated in the README.
- One trace identifier follows a run from extraction to the CRM activity and to the outcome.

## Testing Decisions

> **v0.1.** Built: the seam, the contract suite on the simulated CRM, replayed evals in CI, the regression gate, the nightly live run (it needs the `GROQ_API_KEY` secret). Sizes today: 10 extraction cases, 14 memory cases, no action case; the sizes below are the target ([#12](https://github.com/MartinFerret/gtm-memory/issues/12), [#13](https://github.com/MartinFerret/gtm-memory/issues/13)). Planned: the Apify contract ([#6](https://github.com/MartinFerret/gtm-memory/issues/6)) and runs on the local model ([#13](https://github.com/MartinFerret/gtm-memory/issues/13)).

- A good test drives a workflow through its public entry and asserts on what an outsider can observe: rows in Postgres, the state of the CRM port, the returned proposal. It does not assert on prompts or internal calls.
- One seam: workflows run against a real Postgres with the four external ports (model, CRM, lead source, mailbox) and the clock substituted. No other mocking layer.
- TDD for every module: the test is written first, at that seam.
- Contract tests keep the fakes honest: the same assertions run against each fake and against the real service (Apify, the live model), on demand and weekly. HubSpot's run is switched off: it writes synthetic records and no account may hold them (ADRs 0019, 0021). A fake that drifts from the real service fails its contract.
- Evals run with Vitest and in-house scorers. Evalite was archived on 2026-11-09.
- Two suites, kept separate:
  - **Regression**: must pass at 100 %. Every real failure adds a case here once fixed.
  - **Progress**: tracked over time, allowed to fail.
- Datasets, all synthetic, mostly French:
  - Extraction: 40 annotated cases, precision and recall per field, weighted by the business cost of an error.
  - Memory: 30 cases covering contradiction, change over time, authority conflict, duplicate company, staleness.
  - Actions: 8 cases graded on the final state of the CRM, with pass^k at k = 3. Against the simulated CRM until step 2; none has been run yet.
- CI replays recorded model responses: deterministic, free, and it catches regressions in our code, not in the model.
- A live run goes against Groq at night, inside a token budget. The figures and the split over two nights are in ADR 0014.
- The same suites can run on the local model from the operator's machine, with no quota. Those results are reported separately in `docs/metrics.md`.
- `docs/metrics.md` only contains numbers produced by a run, with the run identifier. No invented or rounded figure.

## Out of Scope

- Sending email, creating drafts, or any other contact with a prospect.
- A graph database. An ADR states what would trigger one.
- A CRM of our own, or rebuilding any HubSpot feature.
- Multi-tenant use, user accounts and roles. One operator.
- Recording calls with prospects.
- Fine-tuning or training any model.
- A hosted deployment. Local only.
- Statistical claims of lift. The system reports counts and says when the sample is too small.

## Further Notes

- The first public release, v0.1, is the smallest subset of these stories that runs the whole loop once on synthetic data; see `docs/v0.1.md`. Its tickets were local working files and are not kept in the repository; open work is in GitHub Issues. The rest is in `docs/roadmap.md`.
- Decision documents are updated in the issue that makes or tests the decision, not at the end.
- Tools and skills used to build this, and why, are listed in `docs/tooling.md`.
