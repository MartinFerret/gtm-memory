# Discarded

Ideas that were tried, then dropped, with the evidence. An entry is added when the evidence exists, not before.

## chrono-node alone for French relative dates

- **Tried:** 2026-11-28, chrono-node 2.10.3, French locale, reference date Tuesday 2026-11-03.
- **Result:** 6 of 6 common expressions failed: 3 unmatched ("dans quinze jours", "sous quinzaine", "d'ici deux semaines"), 3 resolved to a wrong date ("après-demain" as tomorrow, "jeudi en huit" and "lundi en quinze" as the bare weekday).
- **Why it matters:** a wrong date schedules a wrong follow-up, silently.
- **Kept instead:** chrono-node behind a pre-normaliser. See ADR 0017. The six expressions are test cases.

## A first rule for "jeudi en huit"

- **Tried:** 2026-11-28. "The coming Thursday plus seven days", where the coming Thursday is never today.
- **Result:** wrong when the call is itself on a Thursday: it gave two weeks later (2026-11-26 for a call on 2026-11-12) instead of one (2026-11-19). Found while annotating eval case 05 by hand, before any model run.
- **Kept instead:** this week's occurrence of the weekday, today included, plus seven days. The case is a test.

## Add-only memory, resolved at read time

- **Tried:** 2026-11-28, as a second implementation of the memory behind the same eval, after Mem0 moved its open-source version to add-only.
- **Result:** 9 of 14 cases, against 13 of 14 for the explicit update step (run `memory-all-record-20261128T181802Z`). It kept a reworded objection twice, a next step the prospect had pushed back, and a retired decision maker. On the 8 cases with structured values it held the same state as the explicit step.
- **Why it matters:** the three free-text failures are the ones that lead to a wrong action on a prospect.
- **Kept instead:** the explicit update step. See ADR 0004. The add-only variant stays in the eval as the baseline to beat.

## Default reasoning effort for extraction

- **Tried:** 2026-11-28, `openai/gpt-oss-20b` with its default reasoning effort.
- **Result:** up to 1,527 reasoning tokens for a ten-line call, and an empty answer on the second case of the first live run, reported by the provider as a schema failure.
- **Kept instead:** low reasoning effort and an output cap.

## One delayed job per outcome check

- **Considered:** 2026-11-28, a job queued 7 and 30 days ahead for each account. Dropped at design time, before any code: no measurement behind this one, only the argument in ADR 0009.
- **Kept instead:** a due date in our own table and one hourly sweep.
