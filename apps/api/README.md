# @chula-marketplace/api

Home-server backend API for the Chula dorm marketplace, built with NestJS 12 on the Fastify 5 adapter, Kysely (PostgreSQL 17), Garage (S3), and Meilisearch.

## Architecture

Three strict layers, enforced by Nest module boundaries and `.oxlintrc.json` import rules:

- `src/common/` (`CommonModule`, global): Zod-parsed `Config`, `AppError`, `RequestContext`, in-memory `RateLimiterMemory` buckets, and pino logger with redaction.
- `src/http/` (`HttpModule`, presentation): controllers, 6 global guards (internal token, client context, IP rate limit, session/role auth, user rate limit, policy gate), `zod(schema)` validation pipe, and `AppErrorFilter`.
- `src/worker/` (`WorkerModule`, presentation): background `setTimeout` loops for transactional outbox dispatch (`OutboxLoop`) and storage/CDN purge retries (`PurgeLoop`) with graceful shutdown drain.
- `src/jobs/` (presentation): standalone CLI job entrypoints (`hourly.ts`, `nightly.ts`, `reindex.ts`, `reapply-erasures.ts`) built into `dist/jobs/*.js`.
- `src/services/` (`ServicesModule`, business): business rules, transaction boundaries, lock order (user row first), `access_logs`, and `outbox`.
- `src/data/` (`DataModule`, data access): Kysely provider (`app_api` or `app_owner`), SQL repositories, and external adapters (Garage S3, Meilisearch, Google JWKS, Cloudflare, email, webhook).

All routes are served under `/v1` on port `8080` by default. Outside production (`NODE_ENV !== 'production'`), interactive OpenAPI docs are mounted at `http://127.0.0.1:8080/docs` (JSON at `/docs-json`).

## Commands

Run from the repository root (`pnpm -F @chula-marketplace/api <script>`) or inside `apps/api`:

| Command | What it does |
| :--- | :--- |
| `pnpm -F @chula-marketplace/api build` | Compile TypeScript to `dist/` |
| `pnpm -F @chula-marketplace/api typecheck` | Type-check `src/` and `test/` |
| `pnpm -F @chula-marketplace/api lint` | Run oxlint (including layer-boundary checks) |
| `pnpm -F @chula-marketplace/api start:dev` | Build and run in watch mode using root `.env` on port `8080` |
| `pnpm -F @chula-marketplace/api test` | Run unit and Testcontainers integration tests |
| `pnpm -F @chula-marketplace/api test:unit` | Run unit tests only (no Docker required) |
| `pnpm -F @chula-marketplace/api test:integration` | Run integration tests against real Postgres 17, Garage and Meilisearch |
