# 02: A cached lead becomes an account with an arm

**What to build:** A Google Maps lead record, in the shape Apify returns, is ingested once and becomes an account with its identity keys and a permanent arm. Ingesting it again changes nothing. Step 1 uses a synthetic cached dataset; the Apify client sits behind the same port and is not called.

**Blocked by:** 01

**Status:** done (2026-11-28)

- [x] A cached dataset is ingested through the lead source port; no network call is made when the input hash is already cached
- [x] The run's cost is stored as reported
- [x] The account gets keys by the cascade place ID, domain, phone; free mail and social domains are never used as a domain key
- [x] A record sharing a key with an existing account attaches to it instead of creating a second one (merge history and revert are roadmap step 4)
- [x] The arm comes from a deterministic hash, never changes, and about 20 % of a large synthetic batch lands in holdout
- [x] Ingesting the same record twice creates no new row
- [x] Tests cover a lead with no website, a shared phone, and a gmail.com address
- [x] ADRs written: 0005, 0018
