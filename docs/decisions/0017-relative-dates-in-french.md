# 0017: Relative dates: chrono-node, a pre-normaliser, and the date of the source

Status: accepted, 2026-11-28

## Context

"Je vous rappelle mardi prochain" means nothing without the date of the call. A next step with the wrong date is worse than one with no date: it schedules the wrong action. Sources are mostly French.

## Options

1. **The model computes the date.** One less component; date arithmetic is where models are least reliable, and the error is invisible.
2. **chrono-node** with its French locale and the source date as reference ([repository](https://github.com/wanasit/chrono)).
3. **chrono-node plus a small pre-normaliser** for what it gets wrong.

## Decision

Option 3. The model returns the date expression exactly as said and never computes. Code resolves it against the date of the source.

chrono-node 2.10.3 alone, reference Tuesday 2026-11-03, observed on 2026-11-28:

| Said | chrono-node alone | Correct |
|---|---|---|
| après-demain | 2026-11-04 (read as "demain") | 2026-11-05 |
| dans quinze jours | no match | 2026-11-18 |
| sous quinzaine | no match | 2026-11-18 |
| d'ici deux semaines | no match | 2026-11-17 |
| jeudi en huit | 2026-11-05 (read as "jeudi") | 2026-11-12 |
| lundi en quinze | 2026-11-02 (read as "lundi") | 2026-11-23 |

Three of the six are wrong dates, not misses. The pre-normaliser rewrites the first four into forms chrono-node handles and computes "en huit" and "en quinze" itself. `forwardDate` is not used: it turns "vendredi dernier" into a future date.

When nothing resolves, the next step keeps the words and has no date.

## Consequences

- Every new expression that fails in real use becomes a test and, if needed, a rule.
- The normaliser is French only.

## How we would know we were wrong

- Date cases stay under threshold in the extraction eval after the normaliser. Then the model extracts the date with the source date supplied, and the two are compared on the same cases.
- The rule list keeps growing: a sign the library is the wrong base.
