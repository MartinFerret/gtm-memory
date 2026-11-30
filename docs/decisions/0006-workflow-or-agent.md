# 0006: A workflow unless the question is open

Status: accepted, 2026-11-28. One section is added per task as it is built.

## Context

"Agent" is the default answer to everything in this field. An agent chooses its own path, which is what makes it useful for open questions and what makes it hard to test, to explain and to trust near a prospect. Most of this system's tasks have a path that is known in advance.

## Rule

A task is a fixed workflow when its steps are known before it runs. A model may be called inside a step, for one bounded judgement with a schema. A task is an agent only when the path depends on what is found along the way.

## Task by task

| Task | Choice | Why |
|---|---|---|
| Ingest leads | Workflow, no model | Parsing, identity keys and arm assignment are deterministic. What the record states enters memory as third-party data, not as an extraction. |
| Extract facts from a call note | Workflow, one model call | The path is fixed: segment, ask for facts with quotes, check every quote, resolve dates. The model reads; code decides what is kept. |
| Update memory | Workflow, a model call only when needed | Rules settle duplicates and structured changes (a different budget, a different stage). The model is asked whether two free-text facts say the same thing. Authority is checked afterwards, in code. |
| Qualify a lead | Workflow, no model | The same memory must give the same proposals. The rule is short enough to read: not holdout, not a refusal, inside an approach's segment; then a company if the CRM lacks it, a deal once a conversation happened. |
| Execute a proposal | Workflow, no model | Approval check, idempotent write, read-back. Nothing here should be creative. |
| Measure an outcome | Workflow, no model | A scheduled read of the mailbox and the CRM. |
| "What should we do with this account?" | Agent (roadmap step 5) | The only open question. It can read memory, outcomes and CRM state, and propose. It cannot execute. |

## Consequences

- Six of seven tasks are testable with plain assertions on database state.
- The qualification rule is rigid. A lead that deserves an exception needs the operator, or later the advisor.
- A rule that grows many branches is a sign the task was not as fixed as assumed.

## How we would know we were wrong

- A workflow accumulates special cases that only a model could sort out.
- The advisor is only ever asked the same two questions: then those are workflows too.

## Sources

Read on 2026-11-30.

- **The distinction itself** is Anthropic's: "Workflows are systems where LLMs and tools are orchestrated through predefined code paths. Agents, on the other hand, are systems where LLMs dynamically direct their own processes and tool usage". The same article recommends "finding the simplest solution possible, and only increasing complexity when needed", and says "workflows offer predictability and consistency for well-defined tasks". ([Building effective agents](https://www.anthropic.com/engineering/building-effective-agents), December 2024; the page notes that the tooling it describes has changed since, which does not touch the distinction.)
- **The task-by-task table:** no external source. It is our own reading of each task. Its one measured part is the memory update: rules alone pass the 8 cases that need no model, and the model is asked on the 6 others (`docs/metrics.md`, run `memory-all-record-20261128T181802Z`).
- **"Six of seven tasks are testable with plain assertions":** no external source: decision based on our own measurements. The six have their tests in `server/test/` (listed story by story in `docs/v0.1.md`); the seventh, the advisor, is not built.