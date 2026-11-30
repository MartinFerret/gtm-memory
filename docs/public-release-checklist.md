# Before the repository goes public

The operator makes the repository public himself, once every box is checked. Target: Tuesday 8 December 2026.

A box is checked only with what was run or read to check it, and when. An unchecked box says what is missing.

Checked on 2026-11-30, on the branch `release-v0.1`:

- [x] `gitleaks git` over the full history reports no secret. `gitleaks git . --redact`: no leaks found. CI runs the same scan on every push
- [x] No env file, key or token in any commit. The only env file in the history of all branches is `.env.example`; `server/test/repo-hygiene.test.ts` fails if another is tracked
- [x] The real-data directory is git-ignored and has never been tracked. `git log --all -- data/` is empty
- [x] Every dataset, fixture, screenshot and GIF is synthetic and labelled as such. Demo leads: 8 of 8 named "(synthétique)", place IDs `ChIJ-synthetic-…`, phone numbers in a range reserved for fiction, domains under `.example`. Eval cases: the loader refuses a case that is not marked synthetic. Images: the 23 older captures were looked at one by one; 3 from the old interface were removed and the other screens were taken again on the current build; all 24 captures, the 2 mockup images and the GIF show the demo's eight invented businesses, each marked "synthetic" (`.scratch/ui-redesign/README.md`)
- [x] No real company, person, email, phone or domain appears in code, tests, docs or commit messages. No email address outside `.example`, no phone number outside the fiction range, no HubSpot account ID in the tree, the history or the commit messages. One name is real on purpose: the salesperson in the synthetic calls is named after the author, by his decision of 2026-11-30, and the README says so
- [ ] CI is green on the default branch: tests, regression evals, gitleaks. `ci` is green on `main` at `a58c147`, on `ui-redesign` and on `release-v0.1`, but this work is not on `main` yet. **Missing:** the two merges, then a green run on `main`. `nightly-evals` is red every day on `main` because the `GROQ_API_KEY` secret is not set: add the secret or disable the schedule before publishing
- [x] README has the three-line problem, the GIF of one full loop, the one-line launch command, the loop diagram, the links, and the Phoenix licence note. It also has the eval figures with how to read them, the two known errors, and what is planned with its issues. Every relative link resolves
- [x] The launch command works on a fresh clone. `git clone` of this branch into an empty directory, no env file, `docker compose --profile app up --build` on a new volume: "demo seeded: 8 accounts, 34 facts, 4 proposals", simulated CRM, the UI answers, and the Evals snapshot carries the commit of the clone
- [x] `docs/metrics.md` contains only numbers from recorded runs. Every figure was compared with `server/evals/results/*.json` and with the replay; the two margins (0.8495, 0.8211) are computed from the same counts
- [x] Every ADR that relies on an external fact cites its link. The 5 files that cited none were reread on 2026-11-30, and each link was opened that day: 0005, 0006, 0016 and 0021 now quote their sources; 0022 says "No external source: decision based on our own measurements" and points to the measurement files. One claim was wrong and is corrected in place: 0016 said the AI SDK's UI helpers were React-first, and AI SDK UI supports Angular. The claims that have no source and no measurement are named as such in each file
- [x] `docs/discarded.md` has at least one real entry with evidence. It has five
- [x] A licence file is present. `LICENSE` (MIT), and the OFL licence of each embedded typeface in `web/public/fonts/`
- [x] Work tracking moves to GitHub. Open work is in issues 2 to 4 and 6 to 13; `docs/agents/issue-tracker.md` and the "Agent skills" block in `CLAUDE.md` point to GitHub Issues; changes go through pull requests since pull request 1
- [x] No doc mentions a capability that is not in the code. The README, `docs/spec.md` and `docs/roadmap.md` were reread line by line against the code on 2026-11-30. Each of the 58 stories of the spec now ends with its status; the 30 built and the 2 built in part are listed in `docs/v0.1.md` with their code and their test, and every test name cited there was found in the test files; the 26 others are marked planned with their issue. The other docs (`docs/data-model.md`, `docs/build-vs-buy.md`, `docs/tooling.md`, the ADRs other than the five above) were not reread line by line
- [x] Commit history carries no AI attribution. No author, committer or message on any branch matches

Also to do before publishing, not in the list above:

- [ ] The pull requests are merged by the operator, and `main` is what gets published
- [ ] The operator has revoked the HubSpot token that was on his machine
