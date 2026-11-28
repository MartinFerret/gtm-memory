# 0019: Demo and real cannot mix

Status: accepted, 2026-11-28

## Context

The same code runs on synthetic data (demo, evals, CI, screenshots) and on the operator's real leads and CRM. A synthetic company in the real CRM pollutes it. A real prospect in an eval fixture is a privacy incident in a public repository. HubSpot offers developer test accounts, separate from a standard account ([source](https://developers.hubspot.com/docs/getting-started/account-types)).

## Options

1. **One database, a `synthetic` flag on rows.** Every query must filter correctly, forever.
2. **Two environments with separate databases and CRM accounts**, selected by configuration, with guards that refuse to start on a mismatch.
3. **Two deployments of separate code.** Drift between them.

## Decision

Option 2, with three guards:

1. **The database remembers its environment.** The first start writes `demo` or `real` in a one-row table. A later start under the other environment stops with an error that says which variable to fix.
2. **The CRM token is checked against a pinned account ID** for the current environment before anything else runs. No pinned ID, or a different account: the app does not start.
3. **Seeds and evals refuse to run in `real`.**

All three are tested. A repository test also fails if an env file or anything under `data/` is tracked by git.

## Consequences

- Two databases to migrate. Migrations are forward-only files, applied at start.
- A fresh database is claimed by whichever environment starts first; a wrong first start has to be fixed by hand, on purpose.
- Rows keep a `synthetic` flag as a second line of defence for screenshots and exports.

## How we would know we were wrong

- A synthetic row is found in the real database or CRM, or the reverse.
- The guards are bypassed "just once" to get something done.
