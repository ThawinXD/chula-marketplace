# chula-marketplace

A secondhand marketplace for Chulalongkorn University dorm students. The UI is mainly in Thai and payment happens off-platform. The design lives in the High-Level and Low-Level Design documents (HLD v2, LLD v1); this repository follows the layout in LLD §2.1.

## Layout

| Path | What | Status |
| :--- | :--- | :--- |
| `apps/web` | Next.js App Router on Vercel, acting as the BFF | Not started |
| `apps/api` | Fastify API on the home server, behind Cloudflare Tunnel | Not started |
| `packages/shared` | Zod schemas, error codes, limits and status constants used by web and API | Not started |
| [`packages/db`](packages/db) | PostgreSQL 17 migrations, seed data and their tests | Done (LLD §3) |
| `infra/` | Home-server Docker Compose, Garage, Meilisearch, cron, backups | Not started |

## Requirements

* Node.js 24 (`.nvmrc`). If your default is older, run `nvm use 24` first: Vitest 5 and Testcontainers need Node 22 or newer.
* pnpm (version pinned in `package.json`)
* Docker Desktop, running (local database and the integration tests)

## Commands

```powershell
pnpm install
pnpm typecheck     # every package
pnpm test          # every package; the database tests start Postgres 17 containers
```

Database commands (`pnpm db:start`, `pnpm migrate`, `pnpm migrate:new <name>`, …) are described in [packages/db/README.md](packages/db/README.md).

## License

MIT
