FROM node:22-slim AS build
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY server/package.json server/
COPY web/package.json web/
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY web web
RUN pnpm --filter web build

FROM node:22-slim
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY server/package.json server/
COPY web/package.json web/
RUN pnpm install --frozen-lockfile --ignore-scripts --prod --filter server
COPY server/src server/src
COPY server/migrations server/migrations
COPY server/fixtures server/fixtures
RUN mkdir -p /repo/data && chown node /repo/data
COPY --from=build /repo/web/dist/web/browser web-dist
ENV WEB_DIST=/repo/web-dist
WORKDIR /repo/server
USER node
CMD ["node", "src/main.ts"]
