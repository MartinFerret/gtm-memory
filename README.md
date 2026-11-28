# gtm-memory

A shared go-to-market memory for humans and agents, with a closed loop: every action is measured against a permanent holdout group, and the result is written back into memory.

Work in progress. The first release is scoped in [docs/v0.1.md](docs/v0.1.md). This README is replaced when it ships.

## Run it

```sh
docker compose --profile app up --build
```

Then open http://localhost:8787 (the app) and http://localhost:6006 (traces).

## Read the reasoning

- [Spec](docs/spec.md) and [data model](docs/data-model.md)
- [Decisions](docs/decisions/README.md)
- [Build, buy or open source](docs/build-vs-buy.md)
- [Roadmap](docs/roadmap.md)

Traces are viewed with Arize Phoenix, which is under the Elastic License 2.0, not an OSI-approved open-source licence.
