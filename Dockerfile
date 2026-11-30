FROM node:22-slim AS build
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY server/package.json server/
COPY web/package.json web/
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY web web
RUN pnpm --filter web build
# The server's source as it ships: without the eval code, which only the build uses.
COPY server/src /server-src
RUN rm -rf /server-src/evals

# The figures the Evals screen reads (ADR 0022). The recorded model answers are replayed here,
# against a throwaway Postgres that lives for this one step: no key, no network, no model.
# Only evals-snapshot.json leaves this stage. The final image holds no eval code and no recording.
FROM postgres:17 AS evals
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build /repo/node_modules /repo/node_modules
COPY --from=build /repo/server/node_modules /repo/server/node_modules
COPY package.json /repo/package.json
COPY server /repo/server
WORKDIR /repo/server
ENV TEST_DATABASE_ADMIN_URL=postgres://gtm@localhost:54329/postgres GTM_ENV=demo
# The build context is mounted read-only so the commit can be read from .git when there is one.
RUN --mount=type=bind,source=.,target=/ctx,ro \
    gosu postgres initdb -D /tmp/pg -U gtm --auth=trust >/dev/null \
 && gosu postgres pg_ctl -D /tmp/pg -o "-p 54329 -c listen_addresses=localhost" -w start >/dev/null \
 && node node_modules/vitest/vitest.mjs run --config vitest.evals.config.ts evals/extraction.eval.ts \
 && MEMORY_EVAL_SCOPE=all node node_modules/vitest/vitest.mjs run --config vitest.evals.config.ts evals/memory.eval.ts \
 && SNAPSHOT_GIT_DIR=/ctx/.git node src/evals/snapshot-cli.ts /repo/evals-snapshot.json \
 && gosu postgres pg_ctl -D /tmp/pg -m fast -w stop >/dev/null

FROM node:22-slim
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY server/package.json server/
COPY web/package.json web/
RUN pnpm install --frozen-lockfile --ignore-scripts --prod --filter server
COPY --from=build /server-src server/src
COPY server/migrations server/migrations
COPY server/fixtures server/fixtures
RUN mkdir -p /repo/data && chown node /repo/data
COPY --from=build /repo/web/dist/web/browser web-dist
COPY --from=evals /repo/evals-snapshot.json web-dist/evals-snapshot.json
ENV WEB_DIST=/repo/web-dist
WORKDIR /repo/server
USER node
CMD ["node", "src/main.ts"]
