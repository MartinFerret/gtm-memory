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

## Results

### Memory: explicit update step against add-only (deterministic cases)

Run `memory-deterministic-replay-20261128T180145Z`, 8 cases, no model involved. Result file: `server/evals/results/memory-deterministic-replay-20261128T180145Z.json`.

| Variant | Cases passed |
|---|---|
| Explicit update step (what the code ships) | 8 of 8 |
| Add-only, resolved at read time | 6 of 8 |

How to read it:

- On the state of memory the two variants agree on all 8 cases: same current value, same history. A read rule "highest authority, then most recent" is enough for structured values.
- The 2 cases add-only fails are the two where a lower authority contradicts a higher one. It keeps the right value and tells nobody that the sources disagree. This difference is by construction, not a measured surprise.
- This run does not decide ADR 0004. The cases where the variants should really differ need judgement on free text (the same objection reworded, a next step pushed back, a decision maker replaced). There are 6 of them and they need a live model run, which has not happened yet.

### Extraction

No recorded run yet. The eval has 10 annotated cases and its runner; the first live run needs a Groq key.

## Known limits

- **Sample size.** At about 20 leads a month the holdout gains about 4 accounts a month. Nothing will be significant for a long time. Results are counts, accumulated month after month, and are never presented as a trend under the minimum sample.
- **No blinding.** The operator knows which accounts are in the holdout and may treat them differently.
- **Hidden memory.** The memory of holdout accounts is not shown to the operator, so that he prospects them as he would without the tool.
- **Replay.** CI replays recorded model answers. It detects regressions in our code, not in the model.
