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
