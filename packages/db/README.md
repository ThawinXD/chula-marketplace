# @chula-marketplace/db

PostgreSQL 17 schema for the Chula dorm marketplace: [dbmate](https://github.com/amacneil/dbmate) migrations, reference data, and tests that run against a real Postgres 17 container.

## Getting started

The local database is part of the development stack in the repository root's `docker-compose.yml`. Start it with `pnpm dev:up` and `pnpm dev:setup`; the root README has the commands for Windows and for Linux/macOS. `dev:setup` applies every migration as `app_owner` and gives `app_api` the local password `app_api_local`.

The API connects locally with `postgres://app_api:app_api_local@127.0.0.1:55432/marketplace`.

## Commands

Run from the repository root; the migration commands forward to this package. dbmate reads `DATABASE_URL` from the root `.env`.

| Command | What it does |
| :--- | :--- |
| `pnpm migrate` | Apply pending migrations |
| `pnpm migrate:status` | List applied and pending migrations |
| `pnpm migrate:rollback` | Undo the latest migration |
| `pnpm migrate:new <name>` | Create `migrations/<timestamp>_<name>.sql` |
| `pnpm db:psql` | Open `psql` as `app_owner` |
| `pnpm -F @chula-marketplace/db test` | Run this package's tests; each test file gets its own throwaway Postgres 17 container |
| `pnpm -F @chula-marketplace/db exec vitest run tests/grants.test.ts` | Run one test file |

## Layout

```text
migrations/
  20261204000001_core.sql    tables, constraints, indexes, item_phases view
  20261204000002_logs.sql    access_logs (monthly partitions), analytics_events, partition upkeep
  20261204000003_roles.sql   app_api role and its grants
  20261204000004_seed.sql    categories and dorm buildings
tests/
  helpers/db.ts              startDatabase() and test-data helpers; exported as @chula-marketplace/db/testing
  migrations.test.ts         up, full rollback, up again; seed contents
  constraints.test.ts        every rule the database enforces
  grants.test.ts             what app_api may and may not do
  lifecycle.test.ts          item_phases and access-log partition upkeep
```

## Using the test database from another package

The API's integration tests get the same migrated database:

```ts
import { startDatabase } from '@chula-marketplace/db/testing';

const db = await startDatabase();   // Postgres 17 container with every migration applied
```

Add `"@chula-marketplace/db": "workspace:*"` to that package's `devDependencies`.

## Writing a migration

* Every file has a `-- migrate:up` and a `-- migrate:down` section, and dbmate runs each in a transaction.
* Migrations must stay **backward compatible with the API version that is running**: add first, remove in a later release.
* A new table or sequence the API uses needs its `GRANT ... TO app_api` in the same migration. Keep grants minimal: `app_api` must never be able to change or delete `access_logs`, read `erasures`, or hard-delete users or items.
* Enumerations are `TEXT` with `CHECK`, never Postgres enum types. Lengths use `char_length` (code points). Timestamps are `TIMESTAMPTZ`; money is integer THB.
* The `item_phases` view must stay identical to `phaseOf()` in `packages/shared`.
* Add a test for every new constraint or grant.

## Production notes

* The API image copies `packages/db/migrations/` in, and migrations run from it as `app_owner` before each API deploy, after a `pre-deploy` backup.
* The `app_api` password is set out of band on the server (`ALTER ROLE app_api PASSWORD ...`), never in a migration.
* The nightly job calls `maintain_access_log_partitions()` as `app_owner`. It keeps partitions for this month and the next two, so inserts into `access_logs` would fail if it stopped running for about two months.
* The root `docker-compose.yml` is for local development only; production Postgres runs in the home server's compose project with no published ports.
