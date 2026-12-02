# 0007: HubSpot through its REST API for every write

Status: accepted, 2026-11-28. Read paths were exercised against a live account; write paths have never run against HubSpot. Since 2026-11-30 there is no developer test account and the demo never talks to HubSpot (ADR 0019): the first write is roadmap step 2, in the real environment. The MCP comparison for reads is roadmap step 5.

## Context

The system acts in the CRM the team already uses and rebuilds none of it. HubSpot offers two ways in. Its remote MCP server, generally available since April 2026, reads and writes companies, deals, notes and more ([changelog](https://developers.hubspot.com/changelog/remote-hubspot-mcp-server-is-now-generally-available)). It requires OAuth 2.1, and its scopes are derived from its tools rather than chosen by the integrator ([docs](https://developers.hubspot.com/docs/apps/developer-platform/build-apps/integrate-with-the-remote-hubspot-mcp-server)). The REST API accepts a static token with scopes picked one by one.

Creating legacy private apps was removed in the autumn of 2026 ([changelog](https://developers.hubspot.com/changelog/legacy-private-app-creation-sunset)). The static token now comes from a service key ([docs](https://developers.hubspot.com/docs/apps/developer-platform/build-apps/authentication/account-service-keys)).

## Options

1. **REST for everything.**
2. **The remote MCP server for everything.** No adapter to write; scopes we do not choose, including writes we never make.
3. **REST for writes, MCP evaluated for the open-question agent's reads.**

## Decision

Option 3, with the MCP half deferred until the agent exists.

- **Least privilege.** The service key holds eight scopes: read and write on companies, deals and notes, and schema write on companies and deals for one property. Contacts are not granted. If a needed scope turns out to be missing, the operator is told; no broader scope is taken as a workaround.
- **Idempotency.** HubSpot has no idempotency keys. Our account ID is stored on companies and deals in a property created with `hasUniqueValue`, and records are read and written through it. Notes cannot carry such a property, so the key travels in the note body and is looked up before writing.
- **Trace ID.** A line `gtm-trace: <id>` in the body of the note left on the deal. The mapping in Postgres is the source of truth.
- **The right kind of account.** The account-info endpoint reports the account type. The real environment refuses anything but a standard one, and the demo never builds the adapter at all (ADR 0019, amended 2026-11-30; before that the demo accepted a developer test account). This check exists because the first token supplied for the demo belonged to a standard account whose ID had been pinned on purpose: a pinned ID alone would have let synthetic data into it.
- **Behind a port.** Workflows see seven operations addressed by our own account ID. A contract suite runs the same assertions against the in-memory fake and against HubSpot.

## Consequences

- An adapter of about 170 lines to maintain (`server/src/adapters/hubspot-crm.ts`), and HubSpot's API to follow: its docs now present date-versioned paths as current and `/crm/v3` as legacy. The adapter still calls `/crm/v3` and, for one association, `/crm/v4`.
- Finding a note costs one request per note on the deal. Fine for a handful of notes.
- Not yet verified against HubSpot, and now waiting for the first real write in step 2: whether the unique property is accepted on a free account, how HubSpot formats a note body, and what change source it reports for our writes.

## How we would know we were wrong

- The MCP server gains selectable scopes and an approval step of its own.
- The agent answers open questions better through the MCP server's tools than through two or three read tools of ours, measured on the same questions.
- The contract suite starts failing every few weeks because the REST API moves.
