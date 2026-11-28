# 0018: A permanent holdout, analysed by assigned arm

Status: accepted, 2026-11-28. The measurement half is exercised from ticket 07.

## Context

First-generation AI sales tools were graded on activity: emails sent, opens. To know whether this system helps, its results must be compared with what happens without it. The recommended practice is a holdout assigned before any action ([BCG, measuring incrementality](https://web-assets.bcg.com/pdf-src/prod-live/measuring-incrementality-in-next-best-action-programs.pdf)). The first user has about 20 leads a month.

## Options

1. **Before and after.** Compare months with and without the system. Confounded by season, lead quality and the operator's own learning.
2. **A/B on message variants.** Says which variant is better, not whether the system helps at all.
3. **A permanent holdout**: a fixed share of leads the system never acts on.

## Decision

Option 3.

- **Assignment.** At account creation, from a hash of a fixed salt and the first identity key. 20 % holdout. Deterministic, reproducible on any machine, and never changed afterwards.
- **What holdout means.** The operator prospects those accounts as he would without the tool. The system observes read-only, makes no proposal, and hides their memory in the UI so the operator does not benefit from it.
- **Analysis.** By assigned arm, whatever happened next (intention to treat). An account in the treatment arm whose proposals were all rejected still counts as treatment.
- **Reporting.** Counts per arm. Under a minimum sample the dashboard says "sample too small to conclude" and draws no trend. Results accumulate across months.

## Consequences

- At 20 leads a month the holdout gains about 4 accounts a month. Nothing will be significant for a long time. The dashboard says so instead of hiding it.
- The operator knows which accounts are holdout. He may treat them differently, in either direction. This cannot be blinded with one operator and is stated in `docs/metrics.md`.
- One lead in five gets no help from the system. That is the price of knowing.

## How we would know we were wrong

- The operator's behaviour on holdout accounts visibly changes because he knows the arm (for example, they are contacted later or not at all).
- The share is too small to ever conclude at the real volume, and a 50/50 split, which reaches a conclusion fastest, becomes worth its cost.
