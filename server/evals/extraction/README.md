# Extraction eval cases

Every case here is synthetic: invented businesses, invented people, invented conversations. Place IDs start with `ChIJ-synthetic-`. Nothing comes from a real call.

A case is a short French call between the seller ("us") and a prospect, with the facts an annotator expects extraction to find. Annotation rules:

- A fact is expected only when the conversation states it. Nothing inferred.
- `evidence` is the words that prove it. A predicted quote counts when it contains the evidence or is contained in it. Several alternatives may be listed.
- A budget is an amount the prospect states for this purchase. A price quoted by the seller, a competitor's quote or money already spent is not a budget. Several cases contain such traps.
- A next step's `dueDate` is the true calendar date, worked out by hand from the date of the call.
- Cases with nothing to extract are valid cases.
- A fact said twice (proposed by one speaker, confirmed by the other) may be quoted from either segment. A status is a judgement over the whole conversation: any segment is accepted, the stage must be right.
- Annotations are corrected when they are wrong about where a fact can be quoted from. They are never changed to agree with a model about whether a fact exists.

10 of the planned 40 cases exist. Every real extraction failure adds one.
