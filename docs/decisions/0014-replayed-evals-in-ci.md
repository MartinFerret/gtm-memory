# 0014: CI replays recorded model responses; live runs happen at night

Status: accepted, 2026-11-28. The per-request token figures are estimates until the first recorded run.

## Context

Evals must run on every push. Groq's free quota cannot pay for that: the binding limit is tokens per day, not requests ([rate limits](https://console.groq.com/docs/rate-limits)). A live model also makes CI flaky for reasons that are not our code.

## Options

1. **Live evals on every push.** Exceeds the quota and fails randomly.
2. **Hand-written mock answers.** Free and stable, and they test our idea of the model, not the model.
3. **Replay real answers recorded during a live run**; run live on a schedule.

## Decision

Option 3.

- A recording is keyed by a hash of the call site, the instructions, the prompt and the JSON schema. Change any of them and the key changes: the missing recording fails loudly. A stale answer is never reused silently.
- CI replays. It catches regressions in our code: parsing, proof checks, date resolution, the update step, scoring.
- A live run at night catches regressions in the model, and is the only source of numbers in `docs/metrics.md`.

Budget of the nightly run, with estimated tokens per request:

| Suite | Cases × trials × calls | Requests | Est. tokens |
|---|---|---|---|
| Extraction | 40 × 1 × 1 | 40 | 100,000 |
| Memory | 30 × 1 × 1 | 30 | 45,000 |
| Actions (pass^3) | 8 × 3 × 2 | 48 | 96,000 |
| Total | | 118 | 241,000 |

118 requests are 12 % of 1,000 per day. 241,000 tokens exceed 200,000 per day, so the suites alternate: extraction one night, memory and actions the next. The runner waits to stay under the per-minute limit and refuses to start a call once its run budget is spent, so the provider's cap is never what stops it.

## Consequences

- CI is green or red because of our code only.
- A prompt change requires a live run to re-record before CI can pass. That is the point: a prompt change is a model-facing change.
- Recordings are synthetic data committed to the repository.

## How we would know we were wrong

- A model regression reaches real use before a nightly run sees it.
- Re-recording after each prompt change is skipped because it is tedious, and recordings rot.
