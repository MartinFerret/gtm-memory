# 0021: Fakes are kept honest by contract tests

Status: accepted, 2026-11-28. The CRM contract runs against the fake on every push. Its run against HubSpot is switched off since 2026-11-30: it creates synthetic records, and there is no developer test account to hold them (ADR 0019).

## Context

Workflows are tested at one seam: a real Postgres, with the external systems replaced by in-memory fakes. A fake is a claim about how the real service behaves. Nothing stops that claim from going stale, and a test suite that is green against a wrong fake is worse than no suite.

## Options

1. **Trust the fakes.**
2. **Test against the real services on every push.** Slow, rate-limited, and red for reasons that are not our code.
3. **A contract suite**: the same assertions, run against the fake on every push and against the real service on demand and weekly.

## Decision

Option 3. The CRM contract is one function that takes a way to build a CRM and asserts what any adapter must do: read back what was written, create once when asked twice, refuse a deal without its company with a message that says what to do. It is called twice, once with the fake and once with HubSpot.

The model port's contract is the live eval run: same cases, real model. The lead source's contract comes with the first real scrape (roadmap step 2), since it costs credit.

## Consequences

- A behaviour is added to the fake only by adding it to the contract first.
- The run against HubSpot would create a few synthetic records under random IDs. Nothing synthetic goes to the operator's standard account, so that run does not exist today: the weekly workflow is disabled and the contract file refuses to run.
- Until step 2, the fake is a claim about HubSpot that nothing checks. Step 2 has to decide how to check it without synthetic records: for example the same assertions on the first real prospect, by hand.

## How we would know we were wrong

- A bug reaches real use that the fake could not have reproduced.
- The weekly run is red for weeks and nobody looks.
- The first real write in step 2 fails on something the fake accepts.

## Sources

Read on 2026-11-30.

- **The practice** is described by Martin Fowler: contract tests "check that all the calls against your test doubles return the same results as a call to the external service", and "these tests need to be based on the rhythm of changes to the external service. Often running just once a day is plenty." ([Contract Test](https://martinfowler.com/bliki/ContractTest.html)). That is the reason for option 3 and for a cadence apart from every push.
- **What the contract asserts, and that the fake passes it:** no external source: decision based on our own measurements. The assertions are in `server/test/helpers/crm-contract.ts` and run against the fake in `server/test/crm-fake.contract.test.ts`, on every push.
- **That HubSpot passes it:** not known. The contract has never run against HubSpot (ADR 0019).