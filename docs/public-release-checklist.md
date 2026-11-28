# Before the repository goes public

The operator makes the repository public himself, once every box is checked.

- [ ] `gitleaks git` over the full history reports no secret
- [ ] No env file, key or token in any commit
- [ ] The real-data directory is git-ignored and has never been tracked (`git log --all -- data/` is empty)
- [ ] Every dataset, fixture, screenshot and GIF is synthetic and labelled as such
- [ ] No real company, person, email, phone or domain appears in code, tests, docs or commit messages
- [ ] CI is green on the default branch: tests, regression evals, gitleaks
- [ ] README has the three-line problem, the GIF of one full loop, the one-line launch command, the loop diagram, the links, and the Phoenix licence note
- [ ] The launch command works on a fresh clone
- [ ] `docs/metrics.md` contains only numbers from recorded runs
- [ ] Every ADR that relies on an external fact cites its link
- [ ] `docs/discarded.md` has at least one real entry with evidence
- [ ] A licence file is present
- [ ] Work tracking moves to GitHub: the remaining tickets under `.scratch/` become issues, `docs/agents/issue-tracker.md` and the "Agent skills" block in `CLAUDE.md` point to GitHub Issues, and every change from then on goes through a pull request so the history of the work is visible
- [ ] No doc mentions a capability that is not in the code (for example vector search before it exists)
- [ ] Commit history carries no AI attribution
