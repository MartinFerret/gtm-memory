# loop-v1: ticket breakdown

Status: draft for review, 2026-11-28. Source: `docs/spec.md`.

## v0.1: one vertical slice of the whole loop, on synthetic data (scope in `docs/v0.1.md`)

| # | Ticket | Blocked by |
|---|---|---|
| 01 | Walking skeleton: one command, two environments, CI | none |
| 02 | A cached lead becomes an account with an arm | 01 |
| 03 | A call note becomes facts with proof | 01 |
| 04 | Facts enter bi-temporal memory through the update step | 02, 03 |
| 05 | A qualified lead gets a proposal with preview and citations | 04 |
| 06 | Approve in the UI, write to the CRM, verify | 05 |
| 07 | An outcome comes back into memory as evidence | 06 |
| 08 | The loop in one command: demo, action evals, nightly run, README | 07 |
| 09 | Bug: a budget ceiling is extracted a second time as a status | none |
| 10 | Bug: a later next step does not replace the one before it | none |
| 11 | Step 2: real mode on the operator's HubSpot account, behind its safeguards | v0.1 released |

02 and 03 can run in parallel. Step 1 ends with a stop for review.

What the operator must provide, and when:

- Before 01 is pushed: agreement to create the private GitHub repository.
- Before 03's live run (replay works without): a Groq API key.
- Before 06: a HubSpot developer test account and a private app token. The exact scope list is produced in 06.
- Before 08's nightly run: the Groq key and HubSpot test token added as GitHub secrets, and the free-plan limits read from the Groq console.

## After v0.1

See `docs/roadmap.md`.

## Status on 2026-11-30

Decided by the operator on 2026-11-30: v0.1 stays on the simulated CRM, there is no HubSpot developer test account, and the demo never talks to HubSpot (ADR 0019). What was written above about a test account ("Before 06", "Before 08") no longer applies.

| # | Status | Note |
|---|---|---|
| 01, 02, 03, 04, 05, 07 | Done | |
| 06 | Done on the simulated CRM | What needed HubSpot moved to issue #4 |
| 08 | Done on the simulated CRM | Action evals and the whole-loop trace are not done and not in v0.1 |
| 09, 10 | Open | Not fixed for v0.1: published as known errors in `docs/metrics.md`, the README and the Evals screen |
| 11 | Open, not started | Step 2. Nothing in it is executed before the operator says so |

Since 2026-11-30 work is tracked in GitHub Issues. The three open tickets were moved and their files removed: 09 is [#2](https://github.com/MartinFerret/gtm-memory/issues/2), 10 is [#3](https://github.com/MartinFerret/gtm-memory/issues/3), 11 is [#4](https://github.com/MartinFerret/gtm-memory/issues/4). The files left in `issues/` are the closed tickets of v0.1, kept as the record of how it was built.
