# 04: Facts enter bi-temporal memory through the update step

**What to build:** Candidates for an account pass through the explicit update step and land in memory as immutable bi-temporal facts. Contradictions invalidate instead of overwriting, authority is respected, and every decision is recorded with its reason. The add-only alternative is prototyped and compared.

**Blocked by:** 02, 03

**Status:** ready-for-agent

- [ ] A new fact is added; an exact duplicate is ignored; both leave a decision row with a reason
- [ ] A changed budget closes the old fact's validity and keeps it readable
- [ ] A correction supersedes the old record; the account "as known on date T" still shows the old one
- [ ] A model extraction that contradicts a human-entered value changes no fact and is recorded as a conflict
- [ ] No fact row is ever updated except to set `superseded_at` once; a test enforces it
- [ ] Memory evals: contradiction, change over time, authority conflict
- [ ] The add-only variant with resolution at read time runs on the same evals; results for both are in `docs/metrics.md`
- [ ] The losing variant is described in `docs/discarded.md` with its numbers
- [ ] ADRs written: 0002, 0003, 0004
