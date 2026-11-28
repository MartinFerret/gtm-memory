# 01: Walking skeleton: one command, two environments, CI

**What to build:** A fresh clone starts with one command and shows an empty but working system: database migrated, server answering, UI shell loading, traces arriving in Phoenix. The `demo` and `real` environments exist and cannot be confused. CI runs the test suite on every push.

**Blocked by:** None (can start immediately)

**Status:** done (2026-11-28)

- [x] One documented command starts Postgres (with pgvector), Phoenix and the app
- [x] Migrations run forward only; no command resets a database
- [x] The app refuses to start when the HubSpot token does not belong to the account ID pinned for the current environment
- [x] Seed and eval commands refuse to run in `real`
- [x] The data directory for real data and all env files are git-ignored; a test fails if either is tracked
- [x] A health request produces one span visible in Phoenix
- [x] CI runs Vitest against a real Postgres service and fails on a failing test
- [x] The Angular shell is served by the same process as the API
- [x] gitleaks runs as a pre-commit hook and in CI; a commit containing a secret is blocked
- [x] Skills and MCP servers are read, installed and listed in `docs/tooling.md`
- [x] ADRs written: 0001, 0011, 0016, 0019. `docs/build-vs-buy.md` started
- [x] `docs/public-release-checklist.md` exists
- [x] Commits carry no AI attribution; the GitHub repository is private
