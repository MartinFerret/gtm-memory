# 11: Step 2: real mode on the operator's HubSpot account

**What to build:** The real environment writes approved proposals about real prospects to the operator's own HubSpot account, a standard one, without polluting it. There is no developer test account: the first write to HubSpot ever made by this code is a real one, so every safeguard below exists before it.

**Blocked by:** v0.1 released. Also the rest of roadmap step 2 (erasure, opposition list, local model): no real lead is ingested before those.

**Status:** open, not started. Nothing here is executed, and nothing is written to HubSpot, before the operator says so.

**Type:** task

## Decided on 2026-11-30

- One HubSpot account, the operator's standard one. Its ID is never written in this repository: it lives in the real environment's env file only.
- Only real prospects are written to it. Nothing synthetic, ever: no seed, no eval, no contract run.
- The demo never talks to HubSpot (ADR 0019).

## Safeguards to build before the first write

- [ ] **Attach before create.** Before creating a company, look it up in HubSpot by domain and by name. When a record exists, the proposal is "attach to this record", with the existing record shown in the preview, not "create". Today `createCompany` only looks up `gtm_account_id`, so a company the operator entered by hand would be duplicated
- [ ] **A cap of 5 writes a day** in the real environment, enforced on the server, with a message that says when the next write is possible
- [ ] **No schema scope.** The `gtm_account_id` property on companies and deals, and whatever the note marker needs, are created by hand in HubSpot. `ensureProperties` stops creating them and reports what is missing. `crm.schemas.companies.write` and `crm.schemas.deals.write` are removed from the service key; ADR 0007's scope list goes from eight to six
- [ ] **An archive script** that lists every company, deal and note carrying `gtm_account_id` or the note marker, dry run by default, archiving only with an explicit flag. How long HubSpot keeps an archived record restorable is read in its documentation first and cited
- [ ] **A dedicated pipeline stage** (or pipeline) for deals created by gtm-memory, chosen by the operator, so they stay out of his existing forecast. Today `createDeal` takes the first stage of the default pipeline
- [ ] **The account's HubSpot workflows are checked** with the operator for anything that fires when a company or a deal is created: emails, tasks, notifications, enrolments
- [ ] **The first write is one real prospect**, approved in the UI, then checked by hand in HubSpot (fields, association, note, change source) before a second one is allowed

## Carried over from tickets 06 and 08, never done

- [ ] How HubSpot is held to the CRM contract without synthetic records (ADR 0021). The weekly workflow is disabled
- [ ] Whether a dedicated property can hold the trace ID, and whether the property change source distinguishes our writes from human entries
- [ ] The scope list confirmed as the minimum
- [ ] Action evals, final CRM state with pass^3: how to run them when the only real CRM may not hold test records

## Already in place

- The real environment refuses to start unless the token belongs to the pinned account and that account is a standard one; without a token it does not start (`server/src/crm-for-environment.ts`, `server/src/environment.ts`)
- Approving or executing a proposal about an account flagged synthetic is refused in the real environment, before the CRM is called (`server/test/execute-proposal.test.ts`)
- The UI asks for a second confirmation before each write to the real CRM
- Seeds and evals refuse to run in `real`

## Risks seen on 2026-11-30

- The adapter's write paths have never run against HubSpot: the first real write is also their first test
- Duplicates of records entered by hand, until "attach before create" exists
- HubSpot automations firing on creation, not yet looked at
- A write-scoped token for the real account kept in a plain env file on the operator's machine
