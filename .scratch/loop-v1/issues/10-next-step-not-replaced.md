# 10: A later next step does not replace the one before it

**What is wrong:** In the synthetic demo, the call of 3 November ends on "Je vous rappelle mardi prochain avec une proposition" (due 10 November). In the call of 17 November the prospect says "Envoyez-moi le devis vendredi" (due 20 November). Asked to compare the two, the model answered `complete`: "adds new information that does not contradict or duplicate the existing fact". Both next steps are current, one of them a week overdue. The account page shows it as it is.

**Found:** 2026-11-30, when the second demo call was recorded against `openai/gpt-oss-20b`. The recorded answer was not edited.

**Blocked by:** none

**Status:** open

**Type:** bug (memory update)

## Why the rule did not catch it

A next step is compared as free text, so the decision goes to the model. The same answer in the same recording invalidated the budget by rule (1500 to 2000 euros, a structured value). Case J3 of the memory eval, where the prospect asks not to be called for a month, passes: there the second step contradicts the first in words. Here it does not, it simply comes later.

## Eval case

`K1-next-step-replaced-by-a-later-one` in `server/src/evals/memory-cases.ts`, replayed by `pnpm --filter server eval:memory:all` in the test "known memory errors". Declared `open`. It is kept out of the 14 scored cases so the comparison in `docs/metrics.md` stays on the same cases as its recorded run.

## Options to weigh when this is worked on

- A rule: a next step whose due date has passed when a later next step arrives is ended by it. No model needed.
- Tell the model that next steps are single-valued unless both are explicitly still planned. Cheaper to write, harder to trust.
- Leave both and let staleness (`stale_after`) age the old one out. Honest, but the operator sees two next steps.

## Done when

- [ ] The chosen option makes K1 pass in a recorded live run, and the case is switched to `fixed`
- [ ] J3 and the other judgement cases still pass in that run
- [ ] `docs/metrics.md` records the run
- [ ] The demo recordings are re-recorded, and the account page then shows the first next step as ended

## Comments
