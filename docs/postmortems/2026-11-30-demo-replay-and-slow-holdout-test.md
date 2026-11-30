# The demo that worked for one day, and a test that wrote 2,000 accounts

Date: 2026-11-30. Data: synthetic only. Both were found while redesigning the approvals screen, by running the whole suite. Neither reached real data.

## 1. The one-command demo stopped working the day after it was recorded

- **What happened.** On 30 November, `seedDemo` failed on an empty database with "No recorded response for update-memory". The same code had passed on 28 November, the day the model's answers were recorded. `docker compose --profile app up --build` on a fresh machine was therefore broken from 29 November, two days after the README started promising it.
- **Cause.** The synthetic scrape was ingested with the system clock, so its facts were dated "today". The memory-update prompt lists existing facts with their date ("since 2026-11-28"), and a recording is keyed on the whole prompt. The next day the prompt read "since 2026-11-29", the key changed, and no recording matched. The demo test used the system clock too, so it could only fail on a later day.
- **Why it was not seen.** The fresh-stack check and CI both ran on the day of the recording. Nothing ran the demo on another date.
- **Fix.** The synthetic scrape has its own date in `server/fixtures/demo/leads.json` (`scrapedAt`), like the call note has, and the seed ingests it at that date. The replay key itself is unchanged: failing loudly on a changed prompt is what it is for.
- **Guard.** The demo test now plays the seed with a clock set months later (1 March 2027). A replay that depends on the day it runs fails there.
- **Still open.** `simulateWeek` uses the real clock on purpose (it pretends first contact was a week ago). It calls no model, so no recording depends on it.

## 2. A holdout test that timed out on CI

- **What happened.** "About one account in five lands in the holdout" failed on CI with a 20-second timeout, and once locally while a server was running next to the tests.
- **Cause.** To count arms, the test pushed 2,000 synthetic leads through the whole ingestion: 17 seconds on a laptop, against a 20-second limit. Any slower machine failed it. The thing under test, the share, is a property of a pure function.
- **Fix.** The share is measured on `assignArm` over 2,000 keys, with no database. A second test ingests 60 leads and checks that each stored account carries the arm its first key gives, and that both arms occur.
- **Guard.** The server suite went from about 21 seconds to about 3. No test is left near its time limit.
- **Lesson kept.** A test that needs a statistical sample should take it from the function that produces the statistic, and use the slow path only to check that the function is the one being called.
