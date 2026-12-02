# Tooling

What was used to build this repository, and why. Updated when a tool is first used. Each skill was read before it was installed.

## Process

Spec, ADRs, tickets and TDD. No additional methodology on top (no BMAD): one process is enough.

## Skills

Installed skills are not committed. `skills-lock.json` pins the exact commit of each; `npx skills experimental_install` restores them.

| Skill | Source | Used for | Status |
|---|---|---|---|
| grill-me, to-spec, to-tickets | mattpocock-skills plugin 1.3.1 | The step 0 interview, `docs/spec.md`, the ticket breakdown | Used |
| setup-matt-pocock-skills | same | `docs/agents/`, the "Agent skills" block in `CLAUDE.md`, and the local markdown tickets v0.1 was built with. Work moved to GitHub Issues on 2026-11-30 (`docs/agents/issue-tracker.md`) | Used |
| tdd | same | Tests first at the workflow seam | Used from ticket 01 |
| code-review, diagnosing-bugs, codebase-design | same | Review before each stop; bug diagnosis; module boundaries | Not used in v0.1 |
| mcp-builder | anthropics/skills | Our MCP server (roadmap step 6). Its TypeScript v2 guide matches ADR on the SDK version | Installed, not used yet |
| webapp-testing | anthropics/skills | Planned for UI checks and the README GIF. Not used in the end: the GIF and the visual checks were done by driving Chrome directly, which needed no Python | Installed, not used |
| frontend-design | anthropics/skills | The approval screen: a ruled list instead of a card kit, and one deliberate device, the prospect's exact words set in a serif face on a tinted ground, apart from everything the system wrote | Used |
| ui-ux-pro-max | nextlevelbuilder/ui-ux-pro-max-skill | Accessibility and UX checklists, searched locally from CSV files. Its scripts were read: no network access outside its own test suite | Installed, not used yet |

## MCP servers and CLIs

Declared in `.mcp.json`.

| Tool | Used for | Status |
|---|---|---|
| Angular CLI MCP server (`ng mcp`) | Current Angular practices while writing the UI | Configured |
| Context7 | Current docs of AI SDK 7, pg-boss and the MCP SDK before using them | Configured, not loaded in the sessions of v0.1. The docs shipped inside the installed packages were read instead (AI SDK 7 ships its full docs in `node_modules/ai/docs`) |
| Installed package READMEs and type definitions | Same purpose, for what ticket 01 used: Hono's Node server, OpenTelemetry's trace SDK, the Angular project generator. Two APIs differed from what memory suggested (span processors take an options object; `sdk-trace-node` is deprecated in favour of `sdk-trace`) | Used |

## Checks

| Tool | Used for | Status |
|---|---|---|
| Chrome, driven from the session | Looking at the four screens in a real browser on a freshly built stack, approving proposals end to end, and recording `docs/loop.gif` | Used |
| gitleaks 8.30 | Pre-commit hook (`.githooks/pre-commit`, enabled by `pnpm install`) and a CI job that scans the full history | Used |
| GitHub Actions | On every push: the gitleaks scan, typecheck, server tests against Postgres, the replayed evals against their thresholds, UI tests, the colour-contrast check, UI build. At night: one live eval run against Groq | Used |
