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

No recorded run yet. The extraction eval has 10 annotated cases and its runner; the first live run needs a Groq key.

## Known limits

- **Sample size.** At about 20 leads a month the holdout gains about 4 accounts a month. Nothing will be significant for a long time. Results are counts, accumulated month after month, and are never presented as a trend under the minimum sample.
- **No blinding.** The operator knows which accounts are in the holdout and may treat them differently.
- **Hidden memory.** The memory of holdout accounts is not shown to the operator, so that he prospects them as he would without the tool.
- **Replay.** CI replays recorded model answers. It detects regressions in our code, not in the model.
