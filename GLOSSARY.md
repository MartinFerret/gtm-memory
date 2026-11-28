# Glossary

| Term | Meaning |
|---|---|
| Operator | The human who prospects, approves actions and owns the CRM. |
| Account | A business we sell to, or might. |
| Identity key | A value that identifies an account: Google place ID, domain, or phone. |
| Arm | `treatment` or `holdout`. Assigned once per account, never changed. |
| Holdout | Accounts the system observes but never acts on. |
| Source | One raw input: a lead record, a call note, an email, a document. |
| Segment | A span of a source attributed to one speaker. |
| Candidate | A fact proposed by extraction, not yet in memory. |
| Fact | An immutable, typed statement about an account, with provenance and two time axes. |
| Authority | The rank of a fact's origin. A lower rank never replaces a higher one. |
| Memory decision | The recorded result of the update step for one candidate: add, complete, invalidate or ignore, with a reason. |
| Conflict | A candidate that contradicts a fact of higher authority. Shown to the operator, changes nothing. |
| Approach | A segment × angle × channel triplet from the operator's list. The unit that outcomes are counted for. |
| Proposal | An action waiting for, or past, the operator's decision. |
| Preview | The before and after state a proposal would produce in the CRM. |
| Verification | Reading the CRM back after a write. Only a match counts as done. |
| Outcome | Reply, meeting or deal progress, measured 7 and 30 days after first contact. |
| Evidence | An outcome written back into memory as a fact for or against an approach. |
| Port | An interface to an external system: model, CRM, lead source, mailbox, clock. |
| Environment | `demo` (synthetic) or `real`. Separate databases and CRM accounts. |
