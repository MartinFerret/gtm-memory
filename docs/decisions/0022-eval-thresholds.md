# 0022: Eval thresholds, and where the Evals screen gets its figures

Status: accepted, 2026-11-30

## Context

CI replays recorded model answers on every push and fails when extraction scores under two thresholds: 0.85 weighted precision and 0.83 weighted recall (`server/evals/extraction/thresholds.json`). Memory has no threshold: the 8 cases that involve no model must all pass for the design that ships, and the 6 that need a model's judgement are reported.

How the two extraction thresholds came to be, on 2026-11-28:

1. A live run was recorded: `extraction-record-20261128T181659Z`, 0.8261 precision and 0.8000 recall.
2. A fault in our date code was fixed afterwards (a bare weekday about something still to happen resolved to the day of the call). The same recorded answers, replayed, then scored 0.8587 and 0.8316: one next step, worth 3 points, now matches.
3. The thresholds were written just under that replayed score.

So the thresholds were set after seeing the score they gate, on the cases that were read while the instructions were being changed. They say "do not get worse than today". They do not say "this is good enough", and nothing was predicted. The live run itself is under both.

They are also one fact wide. The replay scores 79 weighted points out of 92 for precision and out of 95 for recall. One more wrong fact gives 79 of 93, 0.8495 at best. One more missed fact gives 78 of 95, 0.8211 at best. Either fails CI.

## Options

1. **Leave the thresholds and say nothing.** The README would show two passing figures with no way to know they were drawn around the result.
2. **Lower them to leave room.** A threshold that moves to stay green gates nothing.
3. **Raise them to a target.** There is no target that was chosen before the result, and choosing one now would be the same fault again.
4. **Keep them as a regression gate, say how they were set wherever they are shown, and fix the rule for the next ones.**

## Decision

Option 4.

- **A threshold is never lowered to make CI pass.** If a change makes the score drop, the change is fixed, or the drop is explained in a post-mortem and the eval stays red until a person decides. A threshold only goes down with an ADR that says why the old one was wrong.
- **A threshold goes up** when a recorded run improves, to just under the new replayed score.
- **For any new set of cases, the threshold is set before the first scored run** and committed first. The 30 extraction cases still to write get theirs before they are run. A set whose threshold was chosen after its score is marked so (`setAfterSeeingTheScore` in the thresholds file) and shown so.
- **The current thresholds stay**, marked as set after the fact. They are a regression gate on a development set, and are called that.

Where the figures are shown:

- **The Evals screen reads one static file, `evals-snapshot.json`, made at build time.** A build step replays the committed recordings (no key, no network) and writes the file with the commit, the date of generation and the date of each run. The server runs no eval code and serves no eval route. In the image, `server/evals/` exists in a build stage only.
- **A missing or malformed file is an error on the screen**, never zeros: a figure that was not measured is not drawn.
- **Every place that shows the figures carries the same four lines**: thresholds set after the first replay; the live run under both; the gap is one next step fixed in our date code, not by the model; CI only imposes the 8 memory cases without a model. They are in `docs/metrics.md`, the README and the screen.

## Consequences

- The replay needs a Postgres, because the evals run the real workflows against a real database. The image build starts a throwaway one inside the build stage for that step. The build is a few seconds longer and its second stage is based on the Postgres image.
- `pnpm evals:snapshot` writes the file for local work; it is git-ignored. CI writes it from the replays it has just run.
- A red eval can only be made green by fixing something. That will be uncomfortable the first time a model change costs one fact.
- The cause of the gap between a live run and its replay is written by hand, for one run (`server/evals/extraction/live-vs-replay.json`). After the next live run the screen says the cause is not written yet, until someone writes it.

## How we would know we were wrong

- A threshold is lowered in a commit that also makes CI green.
- A new set of cases appears in `docs/metrics.md` with a threshold dated after its first run.
- The screen and `docs/metrics.md` disagree on a figure.

## Sources

No external source: decision based on our own measurements.

- The live run: `server/evals/results/extraction-record-20261128T181659Z.json` (0.8261 precision, 0.8000 recall).
- Its replay: `pnpm --filter server eval:extraction`, which reads `server/evals/extraction/recordings/`; the same figures are in the third row of the extraction table in `docs/metrics.md` (0.8587 and 0.8316) and on the Evals screen.
- The thresholds and the day they were set: `server/evals/extraction/thresholds.json`.
- The weights behind "79 of 92" and "79 of 95": `errorWeights` in `server/src/evals/extraction-score.ts`. The two margins are asserted in `server/test/evals-snapshot.test.ts`, "both margins are one fact wide".
- The cause of the gap: `docs/postmortems/2026-11-28-first-live-extraction-run.md`, section 4.
- The memory gate: `server/evals/memory.eval.ts`, and run `server/evals/results/memory-all-record-20261128T181802Z.json`.