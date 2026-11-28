# 0021: Fakes are kept honest by contract tests

Status: accepted, 2026-11-28. The CRM contract runs against the fake; its run against HubSpot waits for a developer test account.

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
- The weekly run creates a few synthetic records in the test account under random IDs.
- The run against HubSpot refuses any account that is not a developer test account.

## How we would know we were wrong

- A bug reaches real use that the fake could not have reproduced.
- The weekly run is red for weeks and nobody looks.
