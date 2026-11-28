# 0001: Postgres, not a graph database

Status: accepted, 2026-11-28

## Context

The memory holds typed facts about accounts, with provenance and two time axes. The best-known temporal memory, Graphiti, stores facts as edges of a knowledge graph and needs a graph database: its README lists Neo4j, FalkorDB or Amazon Neptune, and no Postgres option ([source](https://github.com/getzep/graphiti)). The project has one operator, about 20 leads a month, and must start with one command.

## Options

1. **Postgres only.** Facts are rows. Jobs, approvals and audit share the database. Vector and full-text search are available in the same engine when search arrives (roadmap step 4).
2. **Graph database** (Neo4j or FalkorDB), plus Postgres for jobs and approvals. Natural multi-hop traversal; a second datastore to run, back up and keep consistent.
3. **Graphiti as a service.** Python only, and newest information always wins, which contradicts ADR 0003.

## Decision

Option 1. Every question v0.1 asks is about one account: its facts, their history, the outcomes of approaches on similar accounts. None needs more than a join.

v0.1 uses the `pgvector/pgvector` image but does not create the extension: no query needs a vector yet. The extension arrives with the search story.

## Consequences

- One container holds all state. One backup, one migration path.
- Relationship questions ("which accounts share a decision maker with a won deal?") need joins or recursive SQL written by hand.
- Erasure (ADR 0013) is a set of deletes in one database.

## How we would know we were wrong

- Real questions needing several hops appear in the feedback log and fail the memory evals.
- A query needs recursive SQL that nobody wants to maintain.

Either one triggers a prototype on Graphiti or Neo4j, measured against the same evals.
