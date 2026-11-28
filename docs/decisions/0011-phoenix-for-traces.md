# 0011: Phoenix for traces

Status: accepted, 2026-11-28. The part about the trace ID in the CRM activity is added with the first CRM write.

## Context

Every run must be traceable from extraction to the CRM activity. Traces are OpenTelemetry spans following the GenAI semantic conventions, which are still in "Development" status upstream ([source](https://opentelemetry.io/docs/specs/semconv/gen-ai/gen-ai-spans/)). The viewer runs locally and must cost nothing.

## Options

1. **Arize Phoenix.** One container with an embedded database. Accepts OTLP over HTTP on port 6006 ([source](https://arize.com/docs/phoenix/self-hosting/deployment-options/docker)). Licensed under Elastic License 2.0 ([source](https://github.com/Arize-ai/phoenix)).
2. **Langfuse.** MIT for the core. Its Docker Compose file runs web, worker, ClickHouse, MinIO, Redis and Postgres ([source](https://langfuse.com/self-hosting/deployment/docker-compose)).
3. **No viewer**, spans printed to the console.

## Decision

Phoenix. One container fits "one command" and a laptop. Our code only speaks OTLP, so the viewer can be replaced without touching it.

Phoenix 22 turns authentication on by default: an unauthenticated OTLP request gets a 401, observed on 2026-11-28. Locally we set `PHOENIX_ENABLE_AUTH=false` and publish the port on 127.0.0.1 only.

## Consequences

- **Licence.** Elastic License 2.0 is not an OSI-approved open-source licence. It forbids offering the software to others as a hosted service. Running it locally is allowed. The README says so.
- The GenAI conventions may change before they are stable; attribute names would follow.
- In the `real` environment spans carry identifiers, timings and token counts, never prompt or output content.

## How we would know we were wrong

- The licence blocks a use we need, such as a hosted demo.
- The GenAI conventions break at stabilisation and Phoenix lags behind.
- We need features only Langfuse has (dataset runs, prompt management) often enough to justify six more containers.
