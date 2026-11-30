# gtm-memory

A sales team's context is scattered across the CRM, calls, emails and people's heads.
AI sales tools act on it anyway, then report emails sent instead of deals moved.
This is a small, complete alternative: a shared memory that proves what it knows, acts only with approval, and measures the result against leads it never touched.

![One loop: approve a company and a deal backed by the prospect's own words, see each verified in the CRM, read the account's memory, then the measured outcome for both arms and the eval figures](docs/loop.gif)

Everything in the recording is synthetic. All calls, accounts and companies are fictional. The salesperson in the synthetic calls is named after the author.

## Run it

```sh
docker compose --profile app up --build
```

Open http://localhost:8787. Proposals are waiting for your decision. No key and no account are needed: the model's answers are replayed from a recording and approved actions go to a simulated CRM. The demo never talks to a real CRM, even if a token is set. Traces are at http://localhost:6006.

## The loop

```mermaid
flowchart LR
  S[Sources<br/>leads, calls] --> E[Extraction<br/>typed facts, each with an exact quote]
  E --> M[(Shared memory<br/>bi-temporal, authority-ranked)]
  M --> D[Decision<br/>fixed workflows]
  D --> A{Human approval<br/>before / after preview}
  A -->|approved| X[Write to the CRM<br/>then read it back]
  X --> O[Outcome at 7 and 30 days<br/>treated accounts and holdout]
  O -->|evidence for or against the approach| M
```

- **Proof.** A fact from a conversation is kept only with the words that prove it, cut from the source itself. No quote, no fact.
- **Memory that survives change.** Facts are never overwritten. A new budget ends the old one; a correction keeps what we believed before. A model's reading of a call never replaces a value entered by a human: the disagreement is recorded as a conflict instead. Showing conflicts on screen is planned ([#8](https://github.com/MartinFerret/gtm-memory/issues/8)).
- **Nothing without approval.** Every action is a proposal with a before/after preview and the facts behind it. After the write, the CRM is read back; "done" means it holds what was approved. In this version the CRM is a simulated one.
- **A permanent holdout.** One account in five is observed and never acted on. Results are counts for both arms.

## How results are measured

This repository does not claim that anything works. It shows how you would know.

- Replies, meetings and deal progress, 7 and 30 days after first contact. Opens are never a result. In this version the checks are scheduled and their outcomes are simulated: no mailbox is read yet. Observing real replies is planned ([#7](https://github.com/MartinFerret/gtm-memory/issues/7), [#11](https://github.com/MartinFerret/gtm-memory/issues/11)).
- Accounts are assigned to an arm by a hash when they are created, and analysed by assigned arm.
- Under 30 measured accounts per arm the results page shows counts and the sentence "sample too small to conclude". At 20 leads a month that will be the case for a long time.
- In the demo, outcomes are simulated and labelled as simulated everywhere.

Model quality is measured the same way: [docs/metrics.md](docs/metrics.md) holds only numbers from recorded runs, including the unflattering ones.

## Eval figures

Synthetic French cases, `openai/gpt-oss-20b`. The Evals screen of the app shows them with their run files; [docs/metrics.md](docs/metrics.md) has the detail.

| | Replayed in CI | Recorded live, 2026-11-28 | Threshold |
|---|---|---|---|
| Extraction, weighted precision (10 cases) | 0.8587 | 0.8261 | 0.85 |
| Extraction, weighted recall (10 cases) | 0.8316 | 0.8000 | 0.83 |
| Memory, explicit update step (14 cases) | 13 of 14 | 13 of 14 | the 8 cases without a model must pass |
| Memory, add-only, not shipped (14 cases) | 9 of 14 | 9 of 14 | none |
| Actions | no run yet | no run yet | none |

How to read these numbers:

- The thresholds were set after the first replay, not before. They are a regression gate, not a target ([ADR 0022](docs/decisions/0022-eval-thresholds.md)).
- The live run of 2026-11-28 is under both thresholds.
- The gap between the two columns comes from a single next step, worth 3 points, fixed in our date code and not by the model.
- Both margins are one fact wide: one more wrong fact puts precision under 0.85, one more missed fact puts recall under 0.83.
- CI only imposes the 8 memory cases that involve no model.

Two known errors are open and not fixed in this version. Both show in the demo, on Boulangerie Durand:

- A budget ceiling ("Pas plus de 1500 euros") is read a second time as a status ([#2](https://github.com/MartinFerret/gtm-memory/issues/2)).
- A later next step ("Envoyez-moi le devis vendredi") does not replace the one before it: the account shows two current next steps ([#3](https://github.com/MartinFerret/gtm-memory/issues/3)).

## Read the reasoning

- [Decisions](docs/decisions/README.md): one record per choice, with the alternatives and how we would know we were wrong.
- [Build, buy or open source](docs/build-vs-buy.md): what is bought, what is built, and why.
- [Metrics](docs/metrics.md): what is measured and what came out.
- [Discarded](docs/discarded.md): what was tried and dropped, with the evidence.
- [Post-mortems](docs/postmortems/): what broke on first contact with a real model.
- [Spec](docs/spec.md), [v0.1 scope](docs/v0.1.md), [roadmap](docs/roadmap.md), [tooling](docs/tooling.md).

## What v0.1 does not do

Built and tested in this version: lead records and call notes read into typed facts with their proof, a memory that keeps what changed, proposals for a company and a deal, approval, a verified write to a simulated CRM, outcome checks, and the four screens. [docs/v0.1.md](docs/v0.1.md) lists each story with its code and its test.

Planned, not built:

| Not in this version | Issue |
|---|---|
| Writing to a real HubSpot account. The adapter exists and its read paths were exercised; its write paths have never run. Nothing synthetic is ever written to it ([ADR 0019](docs/decisions/0019-separating-demo-and-real.md)) | [#4](https://github.com/MartinFerret/gtm-memory/issues/4) |
| Real leads: the real environment on a local model, erasure, opposition list, do-not-contact, real scrapes with a cost cap, a way to add a call note outside the demo | [#6](https://github.com/MartinFerret/gtm-memory/issues/6) |
| Email, dictated recaps, documents, reading the CRM's state | [#7](https://github.com/MartinFerret/gtm-memory/issues/7) |
| Search over memory, staleness, merging accounts, the account as known on a past date, conflicts on screen | [#8](https://github.com/MartinFerret/gtm-memory/issues/8) |
| Updating a deal after a call, the open-question agent, a suggested email, other kinds of action | [#9](https://github.com/MartinFerret/gtm-memory/issues/9) |
| The MCP server | [#10](https://github.com/MartinFerret/gtm-memory/issues/10) |
| Outcomes observed on real accounts, results over months, autonomy per kind of action | [#11](https://github.com/MartinFerret/gtm-memory/issues/11) |
| Action evals, and one trace followed across the whole loop | [#12](https://github.com/MartinFerret/gtm-memory/issues/12) |
| 40 extraction cases and 30 memory cases (10 and 14 today) | [#13](https://github.com/MartinFerret/gtm-memory/issues/13) |

Real prospect data is never in this repository.

## Develop

```sh
docker compose up -d postgres phoenix
pnpm install
pnpm dev                                # server on :8787, reads .env (see .env.example)
pnpm test                               # server tests, against a real Postgres
pnpm --filter web exec ng test --watch=false
pnpm --filter server eval:extraction    # replays recorded model answers, free
pnpm --filter server eval:memory:all
pnpm evals:snapshot                     # replays both, then writes the file the Evals screen reads
```

Traces are viewed with Arize Phoenix, which is under the Elastic License 2.0, not an OSI-approved open-source licence. Everything else here is MIT.
