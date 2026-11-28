# 03: A call note becomes facts with proof

**What to build:** A synthetic French call note with two speakers is turned into typed fact candidates. Each candidate carries its segment, exact quote, speaker, confidence and resolved dates. Nothing unproven gets through.

**Blocked by:** 01

**Status:** in progress. Blocked on a Groq key for the first recorded run

- [x] The note is split into segments, each attributed to a speaker
- [x] Candidates are produced as structured output validated by the Zod schema of their fact type
- [x] A candidate whose quote is not an exact substring of its segment is rejected and counted
- [x] "mardi prochain" in a note dated in the past resolves against the note's date
- [x] The known chrono-node misses ("après-demain", "dans quinze jours", "jeudi en huit") are eval cases, and the pre-normaliser fixes those it claims to fix
- [x] Extraction evals: 10 of the 40 annotated cases, scorer with precision and recall per type and error weights
- [ ] First recorded run against Groq; thresholds set from it
- [x] Replay and record adapters; a live run against Groq is a separate command
- [ ] CI job replays the recordings (once they exist)
- [ ] The measured tokens per request replace the estimates in the spec's budget table
- [ ] Each extraction is one trace with GenAI spans
- [x] ADRs written: 0008, 0010, 0012, 0014, 0017. `docs/metrics.md` and `docs/discarded.md` started
- [ ] `docs/metrics.md` holds numbers from the first recorded run
