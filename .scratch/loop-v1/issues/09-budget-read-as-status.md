# 09: A budget ceiling is extracted a second time as a status

**What is wrong:** In the synthetic demo call (Boulangerie Durand, 2026-11-03), the prospect says "Pas plus de 1500 euros". The model returns it correctly as a budget, then again as a `status` with stage `curious` and confidence 0.8. A budget ceiling says nothing about where the prospect stands. The proof check lets it through, because the quote is really in the segment: the check proves that the words were said, not that they mean what the type claims.

**Found:** 2026-11-28, by reading the "create the deal" proposal in the approvals screen, where the same quote appears under Budget and under Status.

**Blocked by:** none

**Status:** open

**Type:** bug (extraction)

## Why it is kept visible

The wrong fact stays in the demo data on purpose: it is a real answer of `openai/gpt-oss-20b`, recorded, and it shows why a person reads the proof before anything is written. Status was already the weakest type in the first recorded runs (1 of 5 found, see `docs/metrics.md`).

## Eval case

`server/evals/extraction/known-errors/k01-budget-pris-pour-statut.json`, replayed by `pnpm --filter server eval:extraction` in the test "known extraction errors". It is declared `open`. The test fails if the error disappears without the file saying so, and would fail if it came back after being declared `fixed`. It is kept out of the 10 scored cases so their precision and recall stay comparable with the runs in `docs/metrics.md`.

## Done when

- [ ] The instructions or a rule stop a quote already used for a budget from being returned as a status with nothing else to support it
- [ ] A live recorded run shows the error gone on this case, and the case is switched to `fixed`
- [ ] The scored cases do not lose precision or recall in that same run
- [ ] `docs/metrics.md` records the run

## Also seen in the same answer, not yet a case

"Les clients nous demandent souvent nos horaires pendant les fêtes" was returned as `icp_attribute / current_tools`. It reads more like a need than a tool. To be judged when this ticket is worked on.

## Comments
