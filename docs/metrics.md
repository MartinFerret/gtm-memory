# Metrics

Only numbers produced by a recorded run appear here, each with its run ID. Nothing is estimated, invented or rounded.

## What is measured, and why

| Metric | Why |
|---|---|
| Extraction precision and recall per fact type, weighted by error cost | A wrong decision maker or a missed next step leads to a wrong action on a prospect. |
| Facts rejected by the proof check | How often the model quotes words that are not in the source. |
| Memory behaviour on contradiction, change over time and authority conflict | The memory must stay right when context changes. |
| Final CRM state for actions, pass^k with k = 3 | An action that works two times out of three is not reliable. |
| Reply, meeting and deal progress at 7 and 30 days, by arm | Business results, compared with the holdout. |

Opens are a debugging signal and are never reported as a result.

The Evals screen of the app shows the same figures from a file made at build time by replaying the recordings (ADR 0022).

## How to read these numbers

- **The thresholds were set after the first replay, not before.** 0.85 precision and 0.83 recall were written on 2026-11-28, just under the replayed score they gate. They are a regression gate, not a target (ADR 0022).
- **The live run of 2026-11-28 is under both thresholds**: 0.8261 precision and 0.8000 recall, against 0.8587 and 0.8316 for its replay.
- **The gap comes from a single next step, worth 3 points**, fixed in our date code and not by the model: the answers are the same, our code reads one of them correctly now.
- **Both margins are one fact wide.** One more wrong fact puts precision at 0.8495 at best, under 0.85. One more missed fact puts recall at 0.8211 at best, under 0.83.
- **CI only imposes the 8 memory cases that involve no model.** The 6 that need a model's judgement are reported, not gated.

A threshold is never lowered to make CI pass, and is set before any new set of cases is scored.

## Results

All runs: `openai/gpt-oss-20b` on Groq, reasoning effort low, synthetic French cases. Result files are in `server/evals/results/`, named by run ID.

### Extraction (10 cases, a development set)

| Run | Instructions | Weighted precision | Weighted recall | Rejected by proof check | Tokens per request |
|---|---|---|---|---|---|
| `extraction-record-20261128T181321Z` | v1 | 0.7241 | 0.6632 | 1 | 1,442.2 |
| `extraction-record-20261128T181659Z` | v2 | 0.8261 | 0.8000 | 0 | 1,639.2 |
| Same answers as the second run, replayed after the weekday fix | v2 | 0.8587 | 0.8316 | 0 | (replay) |

Between the first and second run three things changed at once: two fixes in our code, corrected annotations, and new instructions. The gain cannot be attributed to one of them. See `docs/postmortems/2026-11-28-first-live-extraction-run.md`.

Per fact type, last row (true positives, false positives, missed):

| Type | TP | FP | Missed | Precision | Recall |
|---|---|---|---|---|---|
| icp_attribute | 19 | 3 | 1 | 0.8636 | 0.9500 |
| budget | 5 | 1 | 0 | 0.8333 | 1.0000 |
| decision_maker | 4 | 1 | 1 | 0.8000 | 0.8000 |
| next_step | 8 | 1 | 0 | 0.8889 | 1.0000 |
| objection | 4 | 0 | 2 | 1.0000 | 0.6667 |
| status | 1 | 1 | 4 | 0.5000 | 0.2000 |
| buying_reason | 4 | 0 | 0 | 1.0000 | 1.0000 |

What it says:

- **Status is the weak point**: 1 found out of 5. After the instructions asked for explicit statements only, the model stopped guessing and now misses most of them.
- **These 10 cases were read while changing the instructions.** They are a development set and overstate what to expect on new conversations. The 30 cases still to write will be reported separately.
- 10 cases is too few for the per-type figures to be stable: one fact moves a type by 10 to 25 points.

### Known extraction errors (kept out of the scored cases)

Errors the model was seen to make outside the scored cases are kept one file each in `server/evals/extraction/known-errors/`, replayed with the extraction eval, and tracked by an issue. They are not counted in the precision and recall above. On a replay, a known error that is no longer in the state its file declares fails the run. On a live run it is reported as a warning and the run does not fail: the model's answer varies from one night to the next (on 2026-11-30 a live run did not make error k01, which is still open on the recordings), and one answer is not a verdict.

| Case | Error | Seen with | State | Issue |
|---|---|---|---|---|
| `k01-budget-pris-pour-statut` | "Pas plus de 1500 euros" returned as a budget, then again as a status (stage `curious`, confidence 0.8) | `openai/gpt-oss-20b`, prompt `extract-facts/2`, recorded answer of the demo call | open | [#2](https://github.com/MartinFerret/gtm-memory/issues/2) |

### Memory: explicit update step against add-only (14 cases)

Run `memory-all-record-20261128T181802Z`.

| Cases | Explicit update (shipped) | Add-only, resolved at read time |
|---|---|---|
| 8 deterministic, no model involved | 8 of 8 | 6 of 8 |
| 6 needing judgement on free text | 5 of 6 | 3 of 6 |
| Total | 13 of 14 | 9 of 14 |

Details and the decision are in ADR 0004. The explicit step's one failure is a false conflict (J5). Two of add-only's five failures are by construction: it has no way to surface a conflict.

### Known memory errors (kept out of the scored cases)

| Case | Error | Seen with | State | Issue |
|---|---|---|---|---|
| `K1-next-step-replaced-by-a-later-one` | "Envoyez-moi le devis vendredi" (17 November) judged to complete "Je vous rappelle mardi prochain avec une proposition" (3 November, due 10 November) instead of replacing it: two current next steps | `openai/gpt-oss-20b`, recorded answer of the second demo call | open | [#3](https://github.com/MartinFerret/gtm-memory/issues/3) |

### Actions

No run yet.

## Known limits

- **Sample size.** At about 20 leads a month the holdout gains about 4 accounts a month. Nothing will be significant for a long time. Results are counts, accumulated month after month, and are never presented as a trend under the minimum sample.
- **No blinding.** The operator knows which accounts are in the holdout and may treat them differently.
- **Hidden memory.** The memory of holdout accounts is not shown to the operator, so that he prospects them as he would without the tool.
- **Replay.** CI replays recorded model answers. It detects regressions in our code, not in the model.
