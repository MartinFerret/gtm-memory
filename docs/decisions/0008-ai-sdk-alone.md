# 0008: The AI SDK alone, behind our own port

Status: accepted, 2026-11-28. One provider is wired today, Groq; the Ollama one is planned (roadmap step 2).

## Context

The system makes a handful of model calls: extract facts, decide a memory update, and later answer one open question with tools. Every call must return an object validated against a Zod schema. Workflows are fixed sequences; durability comes from the job queue (ADR 0009).

## Options

1. **Vercel AI SDK 7 alone.** `generateText` with `Output.object({ schema })`. `generateObject` is deprecated since v6 ([structured data guide](https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data), [v6 migration](https://ai-sdk.dev/docs/migration-guides/migration-guide-6-0)).
2. **Mastra.** Adds workflows with suspend and resume, memory and its own storage ([docs](https://mastra.ai/docs/workflows/suspend-and-resume)).
3. **LangGraph.js.** Adds interrupts over a checkpointer ([docs](https://docs.langchain.com/oss/javascript/langgraph/interrupts)).
4. **Provider SDKs directly.** One integration per provider; we plan two (Groq today, Ollama for real data).

## Decision

Option 1, and the SDK stays behind a port of our own: one function that takes instructions, a prompt and a schema and returns a validated object with token usage. Workflows depend on the port, not on the SDK.

The port has four implementations: the AI SDK adapter (given a Groq model by `groq-model.ts`), a scripted model for tests, a replay model for CI, and a recorder. A fifth wraps another one to hold an eval run inside its token budget. The SDK's own mock models are not used: the seam is ours, one level above.

The model returns a flat object with every field present and nullable. Strict JSON-schema modes reject optional fields and many unions; the typed value of each fact is built and checked in code.

## Consequences

- Mastra and LangGraph.js would bring a second place for state (their storage, their checkpointer) next to the memory, which is the thing this project is about.
- Human approval is a row in Postgres, not a suspended framework run. It survives restarts by construction.
- AI SDK 7 ships `experimental_extract`, which takes a reference date for relative dates. It is experimental and "may change in patch releases" (package docs, v7.0.184), and its answers carry no quote. Not used; worth a prototype if it stabilises.

## How we would know we were wrong

- We find ourselves rebuilding suspend and resume, or a checkpointer, by hand.
- The open-question agent needs graph-shaped control flow that plain functions make unreadable.
