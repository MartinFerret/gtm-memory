# 07: An outcome comes back into memory as evidence

**What to build:** After an action is verified, outcome checks are scheduled for 7 and 30 days. In step 1 the outcome is simulated and marked as such. When a check runs, the result is written back as an evidence fact tied to the approach, and the next proposal for a similar account cites it.

**Blocked by:** 06

**Status:** done (2026-11-28). The demo command that plays it on synthetic data is part of ticket 08

- [x] Outcome checks are rows with a due date for both arms; an hourly sweep on pg-boss measures what is due (see ADR 0009 for why not one delayed job per check)
- [x] With the clock moved forward 7 days, the check runs once and records reply, meeting and deal progress
- [x] The outcome becomes an `approach_outcome` fact linked to the proposal's trace ID
- [x] The scoreboard shows counts per approach and arm, and "sample too small to conclude" under the minimum
- [x] Opens never appear in the scoreboard
- [x] Simulated outcomes are flagged everywhere they are shown
- [x] A new proposal for an account in the same segment cites the evidence for or against the approach
- [x] The results screen shows both arms with the small-sample wording
- [x] ADR written: 0009
