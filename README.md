# gtm-memory

A sales team's context is scattered across the CRM, calls, emails and people's heads.
AI sales tools act on it anyway, then report emails sent instead of deals moved.
This is a small, complete alternative: a shared memory that proves what it knows, acts only with approval, and measures the result against leads it never touched.

![One loop: approve a proposal backed by the prospect's own words, see it verified in the CRM, then the measured outcome for both arms](docs/loop.gif)

Everything in the recording is synthetic.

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
- **Memory that survives change.** Facts are never overwritten. A new budget ends the old one; a correction keeps what we believed before. A model's reading of a call never replaces what a human entered in the CRM: the disagreement is shown instead.
- **Nothing without approval.** Every action is a proposal with a before/after preview and the facts behind it. After the write, the CRM is read back; "done" means it holds what was approved.
- **A permanent holdout.** One account in five is observed and never acted on. Results are counts for both arms.

## How results are measured

This repository does not claim that anything works. It shows how you would know.

- Replies, meetings and deal progress, 7 and 30 days after first contact. Opens are never a result.
- Accounts are assigned to an arm by a hash when they are created, and analysed by assigned arm.
- Under 30 measured accounts per arm the results page shows counts and the sentence "sample too small to conclude". At 20 leads a month that will be the case for a long time, and the page says so.
- In the demo, outcomes are simulated and labelled as simulated everywhere.

Model quality is measured the same way: [docs/metrics.md](docs/metrics.md) holds only numbers from recorded runs, including the unflattering ones.

## Read the reasoning

- [Decisions](docs/decisions/README.md): one record per choice, with the alternatives and how we would know we were wrong.
- [Build, buy or open source](docs/build-vs-buy.md): what is bought, what is built, and why.
- [Metrics](docs/metrics.md): what is measured and what came out.
- [Discarded](docs/discarded.md): what was tried and dropped, with the evidence.
- [Post-mortems](docs/postmortems/): what broke on first contact with a real model.
- [Spec](docs/spec.md), [v0.1 scope](docs/v0.1.md), [roadmap](docs/roadmap.md), [tooling](docs/tooling.md).

## What v0.1 does not do

It reads one kind of source (a call note) besides lead records, makes one kind of proposal (a company and a deal), and has no search over memory yet. It writes to a simulated CRM only: the HubSpot adapter exists and its read paths were exercised, but its write paths have never run against HubSpot. Writing to a real HubSpot account is step 2 of the [roadmap](docs/roadmap.md), behind the safeguards listed there, and nothing synthetic is ever written to it ([ADR 0019](docs/decisions/0019-separating-demo-and-real.md)). Email, transcription, documents, the open-question agent and the MCP server are on the [roadmap](docs/roadmap.md). Real prospect data is never in this repository.

## Develop

```sh
docker compose up -d postgres phoenix
pnpm install
pnpm dev                                # server on :8787, reads .env (see .env.example)
pnpm test                               # server tests, against a real Postgres
pnpm --filter web exec ng test --watch=false
pnpm --filter server eval:extraction    # replays recorded model answers, free
pnpm --filter server eval:memory:all
```

Traces are viewed with Arize Phoenix, which is under the Elastic License 2.0, not an OSI-approved open-source licence. Everything else here is MIT.
