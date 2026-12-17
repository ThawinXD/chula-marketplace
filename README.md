# chula-marketplace

A secondhand marketplace for Chulalongkorn University dorm students. The UI is mainly in Thai and payment happens off-platform.

## Layout

| Path | What | Status |
| :--- | :--- | :--- |
| [`apps/web`](apps/web) | Next.js App Router on Vercel, acting as the BFF | Scaffold only (`create-next-app`) |
| [`apps/api`](apps/api) | NestJS API on Fastify 5, behind Cloudflare Tunnel | Done (Phases 1–6) |
| [`packages/shared`](packages/shared) | Zod schemas, error codes, limits, normalizers and status constants used by web and API | Done |
| [`packages/db`](packages/db) | PostgreSQL 17: migrations, seed data, generated Kysely table types, tests | Done |
| [`packages/storage`](packages/storage) | Garage (S3) for photos: config, bucket and key setup, tests | Done |
| [`packages/search`](packages/search) | Meilisearch for Thai search: index settings, scoped keys, setup, tests | Done |
| [`infra`](infra) | Home-server production compose: the data stores, API, Cloudflare Tunnel, migrations, backups and restore, `deploy.sh`, cron jobs with alerts, off-server backup check, with tests | Done |
| `docker-compose.yml` | Local development stack: Postgres, Garage and Meilisearch | Done |

## Requirements

* **Node.js 24** (`.nvmrc`). Vitest 5 and Testcontainers need Node 22 or newer.
* **pnpm** (version pinned in `package.json`).
* **Docker**, running:
  * Windows and macOS: Docker Desktop.
  * Linux: Docker Engine with the Compose plugin. Your user must be able to run `docker` without `sudo` (in the `docker` group, or rootless Docker), because the tests talk to the Docker socket directly.

## Getting started

The `pnpm` commands are the same on every system; only switching Node versions differs.

Windows (PowerShell, with nvm-windows):

```powershell
nvm use 24
pnpm install
pnpm dev:env      # create .env with random local-only secrets
pnpm dev:up       # start Postgres, Garage and Meilisearch
pnpm dev:setup    # migrate, set the app_api password, create buckets, index and keys
```

Linux / macOS (bash or zsh, with nvm):

```bash
nvm install       # reads .nvmrc
nvm use
pnpm install
pnpm dev:env      # create .env with random local-only secrets
pnpm dev:up       # start Postgres, Garage and Meilisearch
pnpm dev:setup    # migrate, set the app_api password, create buckets, index and keys
```

`pnpm dev:setup` is safe to run again, and prints the two Meilisearch keys the API needs (`MEILI_SEARCH_KEY`, `MEILI_WRITE_KEY`).

Local services, all on this machine only:

| Service | Address | Production equivalent |
| :--- | :--- | :--- |
| PostgreSQL | `127.0.0.1:55432`, database `marketplace`. The API uses `app_api` / `app_api_local` | `postgres:5432` on the server network |
| Garage S3 API | `http://127.0.0.1:3900` | `http://garage:3900`, and `https://upload.<domain>` for browser uploads |
| Garage images | `http://img.localhost:3902/items/...` | `https://img.<domain>/items/...` |
| Meilisearch | `http://127.0.0.1:7700` (search preview in the browser) | `http://meilisearch:7700` |

## Commands

| Command | What it does |
| :--- | :--- |
| `pnpm typecheck` | Type-check every package |
| `pnpm test` | Run every package's tests against real Postgres 17, Garage and Meilisearch containers |
| `pnpm -F @chula-marketplace/web dev` | Start the web app at `http://localhost:3000` |
| `pnpm -F @chula-marketplace/api start:dev` | Start the API in watch mode at `http://localhost:8080` |
| `pnpm -F @chula-marketplace/storage test` | Run one package's tests |
| `pnpm -F @chula-marketplace/infra test` | Test the production compose file, backups, restore, cron scripts and alerts (see [`infra/README.md`](infra/README.md)) |
| `pnpm dev:up` / `pnpm dev:down` | Start or stop the local stack (data is kept in Docker volumes) |
| `pnpm dev:reset` | Delete all local data, then start and set up again |
| `pnpm db:psql` | Open `psql` as `app_owner` |
| `pnpm db:psql`, then `UPDATE users SET role = 'ADMIN' WHERE email = '…';` | Make a local user an admin (sign in once first); for production see [`infra/README.md`](infra/README.md#user-roles-admin) |
| `pnpm migrate`, `pnpm migrate:status`, `pnpm migrate:rollback` | Apply, list or undo migrations |
| `pnpm migrate:new <name>` | Create a new migration in `packages/db/migrations/` |
| `docker compose run --rm migrate` (in `infra/`, on the server) | Apply migrations to production; see [`infra/README.md`](infra/README.md#migrations) |
| `pnpm db:types` | Regenerate the Kysely table types (`packages/db/src/schema.ts`) after a migration; `--verify` only checks them |

If another project already uses one of these ports, change `POSTGRES_PORT` (and the port in `DATABASE_URL`) in `.env`, or the port mappings in `docker-compose.yml`.

## License

MIT
