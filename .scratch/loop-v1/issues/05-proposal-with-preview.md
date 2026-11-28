# 05: A qualified lead gets a proposal with preview and citations

**What to build:** The qualify-lead workflow reads an account's memory and produces proposals: create the company and a deal, with a suggested approach. Each proposal shows what would change and cites the facts behind it. Holdout accounts never get one.

**Blocked by:** 04

**Status:** ready-for-agent

- [ ] The workflow is a fixed path; the same memory yields the same proposals
- [ ] Each proposal stores its payload, a before/after preview from the CRM port's current state, and its cited facts
- [ ] A proposal with no cited fact cannot be created
- [ ] The approach comes from the operator-defined list
- [ ] The same proposal requested twice yields one row (idempotency key)
- [ ] A holdout account yields no proposal, with a recorded reason
- [ ] ADR written: 0006 (first tasks: qualify lead, extraction, memory update)
