# Home-server API image (NestJS 12 on Fastify 5, Node 24).
# Build from the repository root so workspace packages and the lockfile are in context:
#   docker build -f apps/api/Dockerfile -t marketplace-api:local .

FROM node:24-slim AS base
# Match the pinned version in root package.json ("packageManager").
RUN npm install -g pnpm@12.10.1
WORKDIR /app

# Copy workspace manifests first so dependency installation is cached when only source changes.
FROM base AS manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
COPY packages/db/package.json packages/db/
COPY packages/storage/package.json packages/storage/
COPY packages/search/package.json packages/search/

# Compile apps/api to dist/ using full devDependencies (TypeScript, decorators metadata).
FROM manifests AS builder
RUN pnpm install --frozen-lockfile --filter @chula-marketplace/api...
COPY packages/shared packages/shared
COPY packages/db/src packages/db/src
COPY packages/db/tsconfig.json packages/db/
COPY packages/storage/src packages/storage/src
COPY packages/storage/tsconfig.json packages/storage/
COPY packages/search/src packages/search/src
COPY packages/search/settings.json packages/search/tsconfig.json packages/search/
COPY apps/api apps/api
RUN pnpm -F @chula-marketplace/api build

# Production-only node_modules preserving pnpm workspace symlinks (packages/* stay outside
# node_modules so Node 24 type-stripping runs cleanly on workspace .ts entrypoints).
FROM manifests AS prod-deps
RUN pnpm install --frozen-lockfile --prod --filter @chula-marketplace/api... \
 && mkdir -p packages/shared/node_modules packages/db/node_modules packages/storage/node_modules packages/search/node_modules apps/api/node_modules

FROM node:24-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY --from=prod-deps /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=prod-deps /app/node_modules ./node_modules

COPY --from=prod-deps /app/packages/shared/package.json ./packages/shared/
COPY --from=prod-deps /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=builder /app/packages/shared/src ./packages/shared/src

COPY --from=prod-deps /app/packages/db/package.json ./packages/db/
COPY --from=prod-deps /app/packages/db/node_modules ./packages/db/node_modules
COPY --from=builder /app/packages/db/src ./packages/db/src

COPY --from=prod-deps /app/packages/storage/package.json ./packages/storage/
COPY --from=prod-deps /app/packages/storage/node_modules ./packages/storage/node_modules
COPY --from=builder /app/packages/storage/src ./packages/storage/src

COPY --from=prod-deps /app/packages/search/package.json ./packages/search/
COPY --from=prod-deps /app/packages/search/node_modules ./packages/search/node_modules
COPY --from=builder /app/packages/search/src ./packages/search/src
COPY --from=builder /app/packages/search/settings.json ./packages/search/settings.json

COPY --from=prod-deps /app/apps/api/package.json ./apps/api/
COPY --from=prod-deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/apps/api/dist ./apps/api/dist

USER node
WORKDIR /app/apps/api
EXPOSE 8080
CMD ["node", "dist/main.js"]
