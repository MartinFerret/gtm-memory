# 03: A call note becomes facts with proof

**What to build:** A synthetic French call note with two speakers is turned into typed fact candidates. Each candidate carries its segment, exact quote, speaker, confidence and resolved dates. Nothing unproven gets through.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] The note is split into segments, each attributed to a speaker
- [ ] Candidates are produced as structured output validated by the Zod schema of their fact type
- [ ] A candidate whose quote is not an exact substring of its segment is rejected and counted
- [ ] "mardi prochain" in a note dated in the past resolves against the note's date
- [ ] The known chrono-node misses ("après-demain", "dans quinze jours", "jeudi en huit") are eval cases, and the pre-normaliser fixes those it claims to fix
- [ ] Extraction evals: at least 10 of the 40 annotated cases, precision and recall per field with error weights
- [ ] CI replays recorded model responses; a live run against Groq is a separate command
- [ ] The measured tokens per request replace the estimates in the spec's budget table
- [ ] Each extraction is one trace with GenAI spans
- [ ] ADRs written: 0008, 0010, 0012, 0014, 0017. `docs/metrics.md` started with numbers from a real run
