# 0002: Bi-temporal, immutable facts

Status: accepted, 2026-11-28

## Context

Sales context changes: a budget is revised, a decision maker leaves, a next step is pushed back. The memory must stay right when that happens, and must be able to explain an old decision: what did we believe when we proposed that? Graphiti models this with four timestamps on each edge and never deletes ([paper](https://arxiv.org/html/2501.13956)).

## Options

1. **Overwrite.** One row per fact, updated in place. Simple, and the past is gone.
2. **Append with one timestamp.** History is kept, but "the budget changed" and "we had the budget wrong" look the same.
3. **Bi-temporal.** Two axes: when it was true in the world, and when the system knew it.

## Decision

Option 3, with rows that never change.

- `valid_from` / `valid_to`: true in the world.
- `recorded_at` / `superseded_at`: known to the system.
- The only write allowed on an existing fact is setting `superseded_at` and `superseded_by`, once. A database trigger rejects anything else, so no code path can rewrite history by mistake.

| Situation | What is written |
|---|---|
| New information | Insert a fact. |
| The world changed | Supersede the old row with a copy whose `valid_to` is the new fact's `valid_from`. Insert the new fact. |
| We were wrong | Supersede the old row. Insert the corrected fact with the same `valid_from`. |
| An older source arrives late | Insert it as history that ended when the current fact began. The current fact stays. |

Closing validity by copying, instead of setting `valid_to` in place, keeps "as known on date T" honest: at T we did not yet know the fact had ended.

Borrowed from Graphiti: the four timestamps and invalidation without deletion. Not borrowed: the graph, and its rule that the newest information wins (ADR 0003).

## Consequences

- Three views come from one table: what is true now, the history, and what we knew on a past date.
- More rows than an overwrite model: a change writes two rows and marks one.
- Erasure (ADR 0013) is the single, explicit exception to "nothing is deleted".

## How we would know we were wrong

- "As known on date T" is never used in six months of real use. Then one time axis was enough.
- The copy-on-close rows confuse readers of the data more than they protect it.
