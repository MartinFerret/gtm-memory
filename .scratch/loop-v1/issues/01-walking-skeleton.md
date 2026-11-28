# 01: Walking skeleton: one command, two environments, CI

**What to build:** A fresh clone starts with one command and shows an empty but working system: database migrated, server answering, UI shell loading, traces arriving in Phoenix. The `demo` and `real` environments exist and cannot be confused. CI runs the test suite on every push.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] One documented command starts Postgres (with pgvector), Phoenix and the app
- [ ] Migrations run forward only; no command resets a database
- [ ] The app refuses to start when the HubSpot token does not belong to the account ID pinned for the current environment
- [ ] Seed and eval commands refuse to run in `real`
- [ ] The data directory for real data and all env files are git-ignored; a test fails if either is tracked
- [ ] A health request produces one span visible in Phoenix
- [ ] CI runs Vitest against a real Postgres service and fails on a failing test
- [ ] The Angular shell is served by the same process as the API
- [ ] gitleaks runs as a pre-commit hook and in CI; a commit containing a secret is blocked
- [ ] Skills and MCP servers are read, installed and listed in `docs/tooling.md`
- [ ] ADRs written: 0001, 0011, 0016, 0019. `docs/build-vs-buy.md` started
- [ ] `docs/public-release-checklist.md` exists
- [ ] Commits carry no AI attribution; the GitHub repository is private
