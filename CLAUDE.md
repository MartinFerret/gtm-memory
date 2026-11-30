# gtm-memory

A shared go-to-market memory, with a closed loop measured against a permanent holdout. Start with `docs/spec.md`, `docs/v0.1.md` and `docs/decisions/README.md`.

## Rules

- Nothing is sent to a prospect and nothing is written to a CRM without the operator's explicit approval.
- No real prospect data in the repository. Everything public is synthetic and labelled. Real data lives in `data/` (git-ignored) and in the `real` database only.
- Never commit or print a secret. Never create an account or a key: say what is needed.
- Never reset or wipe a database. Migrations are forward-only SQL files in `server/migrations/`.
- Free to run, TypeScript, the simplest thing that works.
- Commits carry no AI attribution.
- The repository stays private until the operator makes it public (`docs/public-release-checklist.md`).

## How we work

- Tests first, at one seam: a workflow runs against a real Postgres with the external ports (model, CRM, lead source, mailbox) and the clock substituted.
- Before using AI SDK, pg-boss or the MCP SDK, read their current docs (Context7 or the installed package). Do not rely on memory for their APIs.
- A decision is recorded in `docs/decisions/` in the ticket that makes or tests it. Dropped ideas go to `docs/discarded.md` with evidence. `docs/metrics.md` only holds numbers from recorded runs.
- English for code and docs. Synthetic data and eval cases are mostly French.

## Commands

- `docker compose up -d postgres phoenix` then `pnpm dev`: develop.
- `pnpm test`: server tests (needs the Postgres container).
- `pnpm --filter web exec ng test --watch=false`: UI tests.
- `docker compose --profile app up --build`: the whole system in one command.

## Agent skills

### Issue tracker

Work is tracked in GitHub Issues, and every change goes through a pull request. See `docs/agents/issue-tracker.md`. The closed tickets of v0.1 are kept under `.scratch/loop-v1/issues/`.

### Domain docs

Single-context: ADRs in `docs/decisions/`. See `docs/agents/domain.md`.
