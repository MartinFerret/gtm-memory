# 0005: Company identity by a cascade of keys

Status: accepted, 2026-11-28. Merge history and revert arrive with roadmap step 4.

## Context

The same business arrives several times: from two scrapes, from an email, from the CRM. The first plan was to deduplicate on the website domain. The first real user sells websites to very small businesses, so many of his leads have no website, or a Facebook page and a gmail.com address. The domain key fails on the project's own use case.

## Options

1. **Domain only.** Fails as described.
2. **A model decides** whether two records are the same business. Slow, costs a call per pair, and is wrong in ways that are hard to reproduce.
3. **A cascade of deterministic keys**, a model only when keys disagree.

## Decision

Option 3. Keys, in priority order:

1. Google place ID.
2. The registrable domain of the website or of an email address, unless it is a shared domain: mailbox providers, social networks, directories, hosted-page builders.
3. The phone number in E.164.

A record that shares any key with an existing account joins it; the highest-priority key wins when several match. Each key remembers the source it came from. v0.1 stops there. A model for conflicting keys, the merge history and one-click revert come with roadmap step 4.

Parsing is bought, not built: `tldts` for registrable domains, `libphonenumber-js` for phones.

## Consequences

- No model call during ingestion. The same input gives the same accounts on every run.
- The shared-domain list is ours to maintain. A missing entry merges unrelated businesses that use the same page builder.
- Two businesses that share a phone (a franchise switchboard, a shared office) become one account until merges can be reverted.
- A place ID is not permanent. Google says it may change and recommends refreshing one that is more than 12 months old (see Sources). The domain and the phone keep the account findable when that happens; nothing refreshes place IDs yet.

## How we would know we were wrong

- Duplicates survive in real data.
- Merges are reverted more than a few percent of the time once revert exists.
- The shared-domain list keeps growing from real incidents: each one is a post-mortem and a test case.

## Sources

Read on 2026-11-30.

- **Place ID.** "A place ID is a textual identifier that uniquely identifies a place." and "Place IDs may change over time." ([Google Places, place IDs](https://developers.google.com/maps/documentation/places/web-service/place-id))
- **Registrable domain.** "`tldts` is a JavaScript library to extract hostnames, domains, public suffixes, top-level domains and subdomains from URLs." ([tldts](https://github.com/remusao/tldts))
- **Phone numbers.** "A simpler (and smaller) rewrite of Google Android's libphonenumber library in javascript." ([libphonenumber-js](https://gitlab.com/catamphetamine/libphonenumber-js)). That it gives E.164 is not taken from that page: it is checked by our own test, "a business with a website gets its registrable domain and its phone in E.164" (`server/test/ingest-leads.test.ts`).
- **That many of the first user's leads have no website, or a Facebook page and a gmail.com address:** no external source. It is the operator's own observation of his leads, and it is not measured in this repository. What is tested is the behaviour that follows from it: `server/test/ingest-leads.test.ts`, "a page on a shared host or a shared mailbox address is never a domain key".
- **That a model deciding identity is slow and hard to reproduce:** no external source and no measurement of ours. It was not prototyped; the option was set aside on reasoning alone.