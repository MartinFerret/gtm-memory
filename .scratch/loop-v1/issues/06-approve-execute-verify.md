# 06: Approve in the UI, write to the HubSpot test account, verify

**What to build:** The operator sees pending proposals with their previews in the UI, approves, edits or rejects each one. An approved proposal is written to the HubSpot developer test account through the REST API, read back, and marked done only if the CRM matches the preview.

**Blocked by:** 05

**Status:** in progress. Everything is done except what needs a HubSpot developer test account

- [x] The approval screen lists pending proposals with preview, cited facts and quotes
- [x] Reject requires a reason; edit keeps both the original and edited payload
- [x] Nothing is written to HubSpot for a proposal that is not approved; a test proves it against the CRM port
- [x] Approving twice, or retrying after a timeout, creates one CRM object
- [x] After the write, done-gate reads the CRM back; a mismatch ends as failed, never verified
- [ ] The CRM note carries the trace ID; the mapping is stored in Postgres
- [ ] It is checked on the test account whether a dedicated property can hold the trace ID, and whether the property change source distinguishes our writes from human entries; findings recorded in the ADRs
- [x] Every proposal, decision and write is in the audit log
- [x] Every action needs approval; there is no automatic mode in v0.1
- [x] A contract suite defines what any CRM adapter must do and runs against the fake
- [ ] The contract suite runs against the HubSpot test account, on demand and weekly
- [x] The scope list is documented in ADR 0007 and in the adapter
- [ ] The scope list is confirmed as the minimum by a contract run on a test account
- [x] ADRs written: 0007, 0021
