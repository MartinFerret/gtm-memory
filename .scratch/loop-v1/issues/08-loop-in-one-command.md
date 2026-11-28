# 08: The loop in one command: demo, action evals, nightly run, README

**What to build:** A reviewer clones the repository, runs one command, and watches the whole loop on synthetic data: lead, call note, facts with proof, memory update, proposal, approval, CRM write, verification, trace, outcome, evidence. The action evals and the nightly live run are in place. The README explains it.

**Blocked by:** 07

**Status:** in progress. Done on the simulated CRM; the action evals need a HubSpot developer test account

- [x] One command seeds the synthetic scenario and leaves one proposal waiting for approval
- [ ] One trace ID links extraction, memory update, proposal, CRM activity and outcome in Phoenix
- [ ] Action evals grade the final state of the HubSpot test account, with pass^3
- [x] Regression and progress suites are separate; CI fails on any regression case
- [x] The nightly run alternates suites to stay under the daily token limit, stops before the cap, and reports its real usage
- [x] `docs/metrics.md` holds only numbers from recorded runs, each with its run ID
- [x] README: the problem in three lines, a GIF of one full loop, the launch command, a diagram of the loop, links to the ADRs, build-vs-buy and metrics, and the Phoenix licence note
- [x] The README says how results are measured and makes no claim about what works
- [ ] `docs/feedback-log.md` and `docs/postmortems/` exist with the operator's first review notes
- [ ] Stop for review
