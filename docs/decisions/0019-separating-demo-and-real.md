# 0019: Demo and real cannot mix

Status: accepted, 2026-11-28. Amended 2026-11-30: the demo never talks to HubSpot, and there is no developer test account.

## Context

The same code runs on synthetic data (demo, evals, CI, screenshots) and on the operator's real leads and CRM. A synthetic company in the real CRM pollutes it. A real prospect in an eval fixture is a privacy incident in a public repository.

HubSpot offers developer test accounts, separate from a standard account ([source](https://developers.hubspot.com/docs/getting-started/account-types)). The first version of this decision gave the demo one. On 2026-11-30 the operator decided against it: one HubSpot account, his own standard one, used by the real environment only. The token first supplied for the demo belonged to that standard account, with its ID pinned as the demo's on purpose; only the account-type check stood between a seed and his CRM.

## Options

1. **One database, a `synthetic` flag on rows.** Every query must filter correctly, forever.
2. **Two environments with separate databases and CRM accounts**, selected by configuration, with guards that refuse to start on a mismatch. Needs a second HubSpot account for the demo.
3. **Two deployments of separate code.** Drift between them.
4. **Two environments with separate databases; only the real one has a CRM account.** The demo's CRM is simulated, always.

## Decision

Option 4, with five guards:

1. **The database remembers its environment.** The first start writes `demo` or `real` in a one-row table. A later start under the other environment stops with an error that says which variable to fix.
2. **The demo never builds the HubSpot adapter.** Its CRM is the in-memory one whatever the configuration holds: a token left in an env file is ignored, not checked (`server/src/crm-for-environment.ts`). The guard that checks a token refuses the demo outright.
3. **In the real environment the CRM token is checked against a pinned account ID** (`HUBSPOT_ACCOUNT_ID_REAL`) and against the account type, before anything else runs. No pinned ID, a different account, or an account that is not a standard one: the app does not start. Without a token it does not start either: real data never goes to a pretend CRM.
4. **Seeds and evals refuse to run in `real`.**
5. **A synthetic account is never written to the real CRM.** In the real environment, approving or executing a proposal about an account flagged `synthetic` is refused before the CRM is called. This holds even if a synthetic row ends up in the real database.

All five are tested (`server/test/environment.test.ts`, `server/test/execute-proposal.test.ts`). A repository test also fails if an env file or anything under `data/` is tracked by git.

## Consequences

- **v0.1 runs on the simulated CRM only.** The HubSpot adapter is written and its read paths were exercised once; its write paths have never run against HubSpot. The first real write is roadmap step 2, on one real prospect, checked by hand.
- **The HubSpot contract run is switched off** (`.github/workflows/contract.yml`). It creates synthetic records, and there is no account left where that is allowed. The fake is still held to the contract on every push; nothing holds HubSpot to it until step 2 finds another way (ADR 0021).
- **The action evals of the spec (final CRM state, pass^3) run against the simulated CRM or not at all.** None has been run yet.
- Two databases to migrate. Migrations are forward-only files, applied at start.
- A fresh database is claimed by whichever environment starts first; a wrong first start has to be fixed by hand, on purpose.
- Rows keep a `synthetic` flag as a second line of defence for screenshots, exports, and guard 5.
- The demo's env file holds no HubSpot variable. The real environment's token belongs in its own env file, never next to `GTM_ENV=demo`.

## How we would know we were wrong

- A synthetic row is found in the real database or CRM, or the reverse.
- The guards are bypassed "just once" to get something done.
- The first real writes in step 2 behave differently from the simulated CRM in a way the contract suite could have caught on a test account.
