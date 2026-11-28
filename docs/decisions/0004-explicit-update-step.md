# 0004: An explicit update step at write time, not add-only

Status: accepted, 2026-11-28, on 14 cases. To be re-run when the memory eval reaches its planned 30.

## Context

When a new fact arrives, something must decide what it does to the facts already held. Mem0's 2025 paper did this at write time with a model choosing ADD, UPDATE, DELETE or NOOP ([paper](https://arxiv.org/html/2504.19413)). In April 2026 its open-source version dropped that step: "Single-pass ADD-only (one LLM call, no UPDATE/DELETE)", with memories accumulating and retrieval doing the sorting ([migration guide](https://docs.mem0.ai/migration/oss-v2-to-v3)). The authors of the pattern walked away from it. We should not keep it out of habit.

## Options

1. **Explicit update at write time.** Each candidate is compared with the current facts of the same type and attribute and ends as one recorded decision: add, complete, invalidate or ignore. Rules decide duplicates and structured changes; a model is asked only about free text; authority is checked last.
2. **Add-only, resolved at read time.** Store everything. When reading, a rule picks what is current: highest authority, then most recent, for single-valued facts; everything distinct for the others. No model call at write time.

Both were built and run on the same 14 synthetic cases.

## Evidence

Run `memory-all-record-20261128T181802Z`, model `openai/gpt-oss-20b` on Groq, result file in `server/evals/results/`.

| Cases | Explicit update | Add-only |
|---|---|---|
| 8 deterministic (no model involved) | 8 of 8 | 6 of 8 |
| 6 needing judgement on free text | 5 of 6 | 3 of 6 |
| Total | 13 of 14 | 9 of 14 |

Where add-only fails:

- **Reworded objection** (J1): it keeps "too expensive" and "out of their price range" as two objections.
- **Next step pushed back** (J3): the old next step stays current next to the new one. A follow-up would be proposed on a date the prospect asked us to avoid.
- **Decision maker replaced** (J4): the retired decision maker is still listed.
- **Authority conflicts** (D4, D7): it holds the right value and tells nobody the sources disagree. This one is by construction, not a finding.

Where explicit update fails:

- **A sector said again, more precisely** (J5): Google Maps says "Boulangerie", the call says "Boulangerie de quartier". The model called it a replacement, authority blocked it, and a conflict was raised where the sources agree. The operator gets a false alarm.

On the 8 deterministic cases the two variants hold the same state. A read-time rule is enough for structured values.

## Decision

Option 1. The three add-only failures on free text are the ones that lead to a wrong action on a prospect: a stale next step, a wrong decision maker. A read-time rule cannot fix them without a model, and a model at read time would run on every read instead of once per new fact.

## Consequences

- One model call per candidate that needs judgement: 6 calls for these 14 cases. Candidates settled by a rule cost nothing.
- Every decision is recorded with its reason, including the wrong one in J5. Add-only records nothing to audit.
- The J5 failure is known and kept as a failing case in the progress suite. A fix (treating a more specific restatement as the same fact) must be measured on new cases, not tuned on this one.

## How we would know we were wrong

- On the full 30 cases, add-only with a stronger read rule comes within one or two cases, at no model cost.
- False conflicts like J5 are frequent enough in real use that the operator stops reading conflicts.
- The per-candidate model call becomes the bottleneck of ingestion.
