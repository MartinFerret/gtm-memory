# 0012: Cloud model for synthetic data, local model for real data

Status: accepted, 2026-11-28. Only the `demo` half is built. The `real` half (Ollama) is planned for roadmap step 2: no Ollama adapter exists and no local model has been evaluated.

## Context

Everything must be free to run. Real prospect data must not leave the operator's machine unless he decides so after reading a provider's terms. The demo and CI need a model that a reviewer can use without a GPU.

## Options

1. **Groq free tier everywhere.** Fast, no local setup. Real conversations would go to a third party.
2. **Ollama everywhere.** Nothing leaves the machine. CI and reviewers would need a local model.
3. **Groq for synthetic data, Ollama for real data.**

## Decision

Option 3.

- **`demo`**: Groq. Its terms say customer data is not retained by default for inference and is not used for training ([data handling](https://console.groq.com/docs/your-data), [services agreement](https://console.groq.com/docs/legal/services-agreement)). Only synthetic data goes there anyway.
- **`real`** (planned): Ollama, with schema-constrained output through its `format` parameter ([docs](https://docs.ollama.com/capabilities/structured-outputs)). A cloud provider in `real` needs a dedicated setting switched on by the operator.
- **Traces**: in `real`, model spans record no input and no output, only timings and token counts.

## Consequences

- Two models to evaluate once the local one is wired. The same suites will run on both, with results reported separately. Today every figure comes from the Groq model.
- Groq's free limits shape the eval runs (ADR 0014): the published table gives 30 requests and 8,000 tokens per minute, 1,000 requests and 200,000 tokens per day for the models with strict JSON schema ([rate limits](https://console.groq.com/docs/rate-limits)). That table is labelled "Developer plan"; the free-plan values are to be confirmed in the console.
- A prompt tuned on the cloud model may behave differently on the local one.

## How we would know we were wrong

- The local model scores clearly below the cloud one on the same evals, enough to change what the operator is proposed.
- Groq's free tier or its terms change.
