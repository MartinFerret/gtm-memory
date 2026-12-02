# Issue tracker: GitHub Issues

Since 2026-11-30, issues for this repo live in GitHub Issues: https://github.com/MartinFerret/gtm-memory/issues. Every change goes through a pull request that names the issue it answers, so the history of the work is visible.

## Conventions

- One issue per piece of work, with its acceptance criteria as a checklist in the body.
- `bug` for something that is wrong, `enhancement` for something to build.
- A known model error that is kept as an eval case names its issue in the case itself (`issue` in `server/evals/extraction/known-errors/*.json` and in `knownError` of `server/src/evals/memory-cases.ts`). The Evals screen links to it.
- Comments and decisions go on the issue. A decision that outlives the issue goes to `docs/decisions/`.

## When a skill says "publish to the issue tracker"

Create a GitHub issue with `gh issue create`.

## When a skill says "fetch the relevant ticket"

Read the issue with `gh issue view <number>`. The user will normally pass the number.

## Before 2026-11-30

The tickets of v0.1 were local markdown files under `.scratch/`, a working directory that is git-ignored since 2026-12-02. They are not kept in the tree; the commits made before that date still hold them. What v0.1 built is listed in `docs/v0.1.md`, story by story.
