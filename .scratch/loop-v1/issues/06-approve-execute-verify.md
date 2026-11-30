# 06: Approve in the UI, write to the CRM, verify

**What to build:** The operator sees pending proposals with their previews in the UI, approves, edits or rejects each one. An approved proposal is written to the CRM, read back, and marked done only if the CRM matches the preview. In v0.1 the CRM is the simulated one; the HubSpot adapter is written but its writes wait for step 2.

**Blocked by:** 05

**Status:** done (2026-11-30), on the simulated CRM. The operator decided on 2026-11-30 that there is no HubSpot developer test account and that the demo never talks to HubSpot (ADR 0019). The three items that needed HubSpot are moved to issue #4, not done.

- [x] The approval screen lists pending proposals with preview, cited facts and quotes
- [x] Reject requires a reason; edit keeps both the original and edited payload
- [x] Nothing is written to HubSpot for a proposal that is not approved; a test proves it against the CRM port
- [x] Approving twice, or retrying after a timeout, creates one CRM object
- [x] After the write, done-gate reads the CRM back; a mismatch ends as failed, never verified
- [x] The CRM note carries the trace ID; the mapping is stored in Postgres (on the simulated CRM: `execute-proposal.test.ts`, "the deal gets a note with the cited facts and the trace ID")
- Moved to issue #4, not done: whether a dedicated property can hold the trace ID, and whether the property change source distinguishes our writes from human entries
- [x] Every proposal, decision and write is in the audit log
- [x] Every action needs approval; there is no automatic mode in v0.1
- [x] A contract suite defines what any CRM adapter must do and runs against the fake
- Moved to issue #4, not done: holding HubSpot to the contract suite. The weekly workflow is disabled (ADR 0021)
- [x] The scope list is documented in ADR 0007 and in the adapter
- Moved to issue #4, not done: the scope list confirmed as the minimum
- [x] The demo never builds the HubSpot adapter, and a synthetic account is refused in the real environment, both tested (ADR 0019)
- [x] ADRs written: 0007, 0021
