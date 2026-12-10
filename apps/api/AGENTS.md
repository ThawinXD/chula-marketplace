# AGENTS.md

## Architecture

`@chula-marketplace/api` is a **NestJS 12** service running on the **Fastify 5** adapter (`@nestjs/platform-fastify`), organized into three strict layers:

1. **Presentation** (`src/http/`, `src/worker/`, `src/jobs/`):
   - Controllers declare `@Auth()`, optional `@RateBucket()` and `@PolicyExempt()`, validate inputs with the `zod(schema)` pipe using schemas from `@chula-marketplace/shared`, and call **one** service method with `@Ctx() ctx: RequestContext`.
   - Never run SQL, open transactions, call external adapters, or make business decisions.
2. **Business** (`src/services/`):
   - Owns all business rules, transaction boundaries (`this.db.transaction().execute(...)`), lock ordering (**user row first, then item rows**), `access_logs` writes, and `outbox` enqueues.
   - Throws `AppError` with a shared error code — never Nest `HttpException` or `HttpStatus`, never imports Fastify, and never reads `process.env` directly (inject `CONFIG`).
3. **Data access** (`src/data/repositories/`, `src/data/adapters/`):
   - Repositories contain all SQL (Kysely + hand-written locking queries), take `Db` or `Tx` as the first parameter, never start transactions of their own, and map `snake_case` columns to `camelCase` objects.
   - Adapters wrap Garage (S3), Meilisearch, Google JWKS, Cloudflare cache purge, email, and admin webhook alerts.

Layer boundaries are enforced both at startup (Nest module imports: `HttpModule` -> `ServicesModule` -> `DataModule`) and in lint (`.oxlintrc.json` `no-restricted-imports` overrides).

## Conventions & Tooling

- **ESM & TypeScript 7:** Compiles to `dist/` via `tsc -p tsconfig.build.json` (`experimentalDecorators`, `emitDecoratorMetadata`, `rewriteRelativeImportExtensions`). Relative imports name `.ts` files.
- **Never `import type` a class Nest injects:** Dependency injection reads constructor parameter metadata at runtime; type-only imports erase it and break boot.
- **Validation:** Use `zod(schema)` from `src/http/zod.pipe.ts` with schemas from `@chula-marketplace/shared` (never `class-validator` or `StandardSchemaValidationPipe`) so errors match the `{ error: { code, message, details } }` contract.
- **Rate limiting:** Uses `rate-limiter-flexible` (`RateLimiterMemory` via `LIMITERS` in `CommonModule`) driven by `RATE_LIMITS` from `@chula-marketplace/shared` (never `@nestjs/throttler`).
- **Logging:** Structured JSON to stdout via `pino` with redaction for auth headers, tokens, emails, and contact links.
- **Default port:** `8080` (`API_PORT` / `PORT`), avoiding conflict with `apps/web` on `3000`.
- **Testing:** Vitest 5. Unit tests sit alongside source files as `src/**/*.spec.ts`; integration tests sit in `test/**/*.test.ts` and exercise the full Nest Fastify app through `app.inject()` against real Postgres 17, Garage, and Meilisearch Testcontainers.
- **No external design-doc citations:** Never mention internal design document section numbers in code, comments, test names, or READMEs; state the rule itself.
