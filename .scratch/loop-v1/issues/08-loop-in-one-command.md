# 08: The loop in one command: demo, action evals, nightly run, README

**What to build:** A reviewer clones the repository, runs one command, and watches the whole loop on synthetic data: lead, call note, facts with proof, memory update, proposal, approval, CRM write, verification, trace, outcome, evidence. The action evals and the nightly live run are in place. The README explains it.

**Blocked by:** 07

**Status:** done (2026-11-30), on the simulated CRM. Three items are closed without being done, and say so below.

- [x] One command seeds the synthetic scenario and leaves one proposal waiting for approval
- Not done, not in v0.1: one trace ID across the whole loop in Phoenix. The execution trace ID is written on the CRM note and stored; the link from extraction to outcome has not been checked in Phoenix
- Not done, not in v0.1: action evals with pass^3. There is no HubSpot test account (ADR 0019); `docs/metrics.md` says "Actions: no run yet". Against the real account they belong to step 2 (ticket 11)
- [x] Regression and progress suites are separate; CI fails on any regression case
- [x] The nightly run alternates suites to stay under the daily token limit, stops before the cap, and reports its real usage
- [x] `docs/metrics.md` holds only numbers from recorded runs, each with its run ID
- [x] README: the problem in three lines, a GIF of one full loop, the launch command, a diagram of the loop, links to the ADRs, build-vs-buy and metrics, and the Phoenix licence note
- [x] The README says how results are measured and makes no claim about what works
- [x] `docs/postmortems/` exists with two post-mortems. `docs/feedback-log.md` does not exist yet: it starts with real use, in step 2
- [x] Stop for review: the operator's decisions of 2026-11-30 (simulated CRM for v0.1, Evals screen, known errors 09 and 10 published as they are)
