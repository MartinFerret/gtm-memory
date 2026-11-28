# 0003: A lower authority never replaces a higher one

Status: accepted, 2026-11-28. The CRM echo check is exercised when CRM state is read (roadmap step 3).

## Context

The same fact reaches the memory from sources of very different reliability: a field the operator typed in the CRM, a note he wrote, a phone number from Google Maps, a model's reading of a call. In the memory systems studied, the most recent information wins: Graphiti "consistently prioritizes new information" ([paper](https://arxiv.org/html/2501.13956)), and Letta's shared blocks are last-write-wins ([docs](https://docs.letta.com/guides/agents/memory-blocks)). With that rule, a model that misreads one call overwrites what a human entered on purpose.

## Options

1. **Newest wins.**
2. **Highest confidence wins.** A model's confidence in itself is not a measure of reliability.
3. **A fixed rank between kinds of source.**

## Decision

Option 3. Highest first:

1. A CRM field entered by a human
2. A human note
3. Third-party data, such as Google Maps
4. A model extraction

Measured outcomes are a separate kind, used only for evidence.

- A candidate may replace a fact of equal or lower rank. Against a higher rank it changes nothing, and the decision is recorded as a **conflict** shown to the operator: the call says one thing, the CRM another, and a human decides.
- The check runs last, after whoever decided, rule or model. A model cannot argue its way past it.
- **No laundering.** A value our own system wrote to the CRM must not come back as "entered by a human". Two checks, either one enough: HubSpot's change source for the property, and our own write log. A CRM value equal to what we wrote is an echo and creates no fact, whatever HubSpot labels it.
- A model extraction is only stored with the quote that proves it; the database refuses it otherwise.

## Consequences

- A correct model extraction can lose to a stale CRM field. The conflict makes that visible instead of silent, and the fix is to update the CRM, which is where the truth is supposed to live.
- The rank is coarse: every human note outranks every extraction, whatever their age.

## How we would know we were wrong

- The operator keeps resolving conflicts in favour of the lower source. Then age or confidence should count.
- Conflicts pile up unread: the rule produces work nobody does.
