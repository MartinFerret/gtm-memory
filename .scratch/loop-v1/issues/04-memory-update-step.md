# 04: Facts enter bi-temporal memory through the update step

**What to build:** Candidates for an account pass through the explicit update step and land in memory as immutable bi-temporal facts. Contradictions invalidate instead of overwriting, authority is respected, and every decision is recorded with its reason. The add-only alternative is prototyped and compared.

**Blocked by:** 02, 03

**Status:** in progress. The update step is done; the comparison with add-only needs live model runs (Groq key)

- [x] A new fact is added; an exact duplicate is ignored; both leave a decision row with a reason
- [x] A changed budget closes the old fact's validity and keeps it readable
- [x] A correction supersedes the old record; the account "as known on date T" still shows the old one
- [x] A model extraction that contradicts a human-entered value changes no fact and is recorded as a conflict
- [x] No fact row is ever updated except to set `superseded_at` once; a test enforces it
- [x] Memory evals: 14 cases (contradiction, change over time, duplicate, authority, late arrival, restatement, addition, replacement); the 8 deterministic ones run in CI
- [x] The add-only variant runs on the same cases; deterministic results for both are in `docs/metrics.md`
- [ ] The 6 judgement cases run against the live model for both variants (needs the Groq key)
- [ ] The losing variant is described in `docs/discarded.md` with its numbers
- [x] ADRs written: 0002, 0003
- [ ] ADR written: 0004, with the comparison
