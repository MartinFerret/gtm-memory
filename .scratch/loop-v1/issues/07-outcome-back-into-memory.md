# 07: An outcome comes back into memory as evidence

**What to build:** After an action is verified, outcome checks are scheduled for 7 and 30 days. In step 1 the outcome is simulated and marked as such. When a check runs, the result is written back as an evidence fact tied to the approach, and the next proposal for a similar account cites it.

**Blocked by:** 06

**Status:** ready-for-agent

- [ ] Outcome checks are scheduled as delayed jobs in Postgres for both arms
- [ ] With the clock moved forward 7 days, the check runs once and records reply, meeting and deal progress
- [ ] The outcome becomes an `approach_outcome` fact linked to the proposal's trace ID
- [ ] The scoreboard shows counts per approach and arm, and "sample too small to conclude" under the minimum
- [ ] Opens never appear in the scoreboard
- [ ] Simulated outcomes are flagged everywhere they are shown
- [ ] A new proposal for an account in the same segment cites the evidence for or against the approach
- [ ] The results screen shows both arms with the small-sample wording
- [ ] ADR written: 0009
