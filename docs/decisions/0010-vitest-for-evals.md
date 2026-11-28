# 0010: Evals run on Vitest, with our own scorers

Status: accepted, 2026-11-28

## Context

Evals exist from the first day: extraction precision and recall per field, memory behaviour on contradictions, final CRM state for actions. They must run in CI and fail the build on a regression.

## Options

1. **Evalite.** Built for LLM evals on top of Vitest. Its repository was archived on 2026-11-09 and describes itself as deprecated and no longer maintained; version 1.0 never left beta ([repository](https://github.com/mattpocock/evalite)).
2. **Plain Vitest**, with scorers written here.
3. **A hosted eval platform.** Not free, and synthetic or not, we do not want case data to leave the machine by default.

## Decision

Option 2. An eval is a Vitest test in a separate suite: it runs the real workflow against a real Postgres, scores the result with a pure function, and compares to a threshold.

- Scorers are deterministic. A predicted fact matches an expected one on type, segment, overlapping quote and its key value (amount, date, stage, name). No model judges another model.
- Each fact type has an error weight: a wrong decision maker costs more than a missed sector. The weights are in code, next to the scorer.
- Thresholds come from a recorded run. Until one exists the eval reports and asserts nothing: a guessed threshold would be an invented number.

## Consequences

- No eval UI. Results are JSON files with a run ID, and a table in the terminal.
- Scorers are code we own and test like any other code.

## How we would know we were wrong

- Scorer and reporting code grows larger than the evals it serves.
- We need side-by-side comparison of runs often enough that reading JSON becomes the bottleneck.
