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
| 06 | Approve in the UI, write to the HubSpot test account, verify | 05 |
| 07 | An outcome comes back into memory as evidence | 06 |
| 08 | The loop in one command: demo, action evals, nightly run, README | 07 |

02 and 03 can run in parallel. Step 1 ends with a stop for review.

What the operator must provide, and when:

- Before 01 is pushed: agreement to create the private GitHub repository.
- Before 03's live run (replay works without): a Groq API key.
- Before 06: a HubSpot developer test account and a private app token. The exact scope list is produced in 06.
- Before 08's nightly run: the Groq key and HubSpot test token added as GitHub secrets, and the free-plan limits read from the Groq console.

## After v0.1

See `docs/roadmap.md`.

## Status on 2026-11-28

| # | Status | Waiting for |
|---|---|---|
| 01, 02, 05, 07 | Done | |
| 03 | Code, 10 cases and runner done | Groq key: first recorded run, thresholds, eval job in CI, numbers in metrics |
| 04 | Update step done; comparison run on the 8 deterministic cases | Groq key: the 6 judgement cases, then ADR 0004 |
| 06 | Done against the in-memory CRM, with the approval screen | HubSpot token: adapter, contract run, scope list, trace-ID property check |
| 08 | Not started | Both keys: the demo needs a recorded extraction, the action evals need the HubSpot test account |
