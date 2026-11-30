# Before the repository goes public

The operator makes the repository public himself, once every box is checked. Target: Tuesday 8 December 2026.

A box is checked only with what was run to check it, and when. An unchecked box says what is missing.

Checked on 2026-11-30, on the branch `release-v0.1`, commit `3401b41`:

- [x] `gitleaks git` over the full history reports no secret. `gitleaks git . --redact`: 23 commits scanned, no leaks found. CI runs the same scan on every push
- [x] No env file, key or token in any commit. The only env file in the history of all branches is `.env.example`; `server/test/repo-hygiene.test.ts` fails if another is tracked
- [x] The real-data directory is git-ignored and has never been tracked. `git log --all -- data/` is empty
- [ ] Every dataset, fixture, screenshot and GIF is synthetic and labelled as such. Checked: the demo leads (8 of 8 named "(synthétique)", place IDs `ChIJ-synthetic-…`, phone numbers in a range reserved for fiction, domains under `.example`), the eval cases (the loader refuses a case that is not marked synthetic), the new GIF and the 6 new captures. **Missing:** the 23 older captures under `.scratch/ui-redesign/` were not looked at one by one. They were all taken on the demo, which only holds synthetic data
- [ ] No real company, person, email, phone or domain appears in code, tests, docs or commit messages. Checked: no email address outside `.example`, no phone number outside the fiction range, no HubSpot account ID in the tree, the history or the commit messages. **For the operator to decide:** the seller in the synthetic calls is called "Martin" (11 cases and both demo calls), which is the operator's own first name
- [ ] CI is green on the default branch: tests, regression evals, gitleaks. `ci` is green on `main` at `a58c147` and on `ui-redesign` at `a22402c`, but this work is not on `main` yet. **Missing:** the merge, then a green run on `main`. `nightly-evals` is red every day on `main` because the `GROQ_API_KEY` secret is not set: add the secret or disable the schedule before publishing
- [x] README has the three-line problem, the GIF of one full loop, the one-line launch command, the loop diagram, the links, and the Phoenix licence note. It also has the eval figures with how to read them, and the two known errors. Every relative link resolves
- [x] The launch command works on a fresh clone. `git clone` of this branch into an empty directory, no env file, `docker compose --profile app up --build` on a new volume: "demo seeded: 8 accounts, 34 facts, 4 proposals", simulated CRM, the UI answers, and the Evals snapshot carries the commit of the clone
- [x] `docs/metrics.md` contains only numbers from recorded runs. Every figure was compared with `server/evals/results/*.json` and with the replay; the two margins (0.8495, 0.8211) are computed from the same counts
- [ ] Every ADR that relies on an external fact cites its link. 14 of the 19 ADR files cite at least one link. **Missing:** 0005, 0006, 0016, 0021 and 0022 cite none and were not reread to confirm that they rely on no external fact
- [x] `docs/discarded.md` has at least one real entry with evidence. It has five
- [x] A licence file is present. `LICENSE` (MIT), and the OFL licence of each embedded typeface in `web/public/fonts/`
- [x] Work tracking moves to GitHub. The three open tickets are issues 2, 3 and 4; `docs/agents/issue-tracker.md` and the "Agent skills" block in `CLAUDE.md` point to GitHub Issues; changes go through pull requests since pull request 1
- [ ] No doc mentions a capability that is not in the code. Checked for HubSpot: every doc now says that v0.1 writes to a simulated CRM only. **Missing:** the other docs were not reread line by line against the code
- [x] Commit history carries no AI attribution. No author, committer or message on any branch matches

Also to do before publishing, not in the list above:

- [ ] The pull requests are merged by the operator, and `main` is what gets published
- [ ] The operator has revoked the HubSpot token that was on his machine
