# @chula-marketplace/db

PostgreSQL 17 schema for the Chula dorm marketplace: [dbmate](https://github.com/amacneil/dbmate) migrations, reference data, and tests that run against a real Postgres 17 container. The design is the Low-Level Design (LLD §3), kept with the project documents.

## Getting started

From the repository root (see the root README for requirements):

```powershell
pnpm install
Copy-Item packages/db/.env.example packages/db/.env   # then pick your own local password
pnpm db:start                    # Postgres 17 on 127.0.0.1:5432
pnpm migrate                     # apply every migration as app_owner
pnpm db:dev-password             # give app_api the local password app_api_local
```

The API connects locally with `postgres://app_api:app_api_local@127.0.0.1:5432/marketplace`.

## Commands

Run from the repository root (they forward to this package), or from `packages/db` itself.

| Command | What it does |
| :--- | :--- |
| `pnpm db:start` / `pnpm db:stop` | Start or stop the local database (data is kept in a Docker volume) |
| `pnpm db:reset` | Delete the local database, recreate it and apply every migration |
| `pnpm db:psql` | Open `psql` as `app_owner` |
| `pnpm migrate` | Apply pending migrations |
| `pnpm migrate:status` | List applied and pending migrations |
| `pnpm migrate:rollback` | Undo the latest migration |
| `pnpm migrate:new <name>` | Create `migrations/<timestamp>_<name>.sql` |
| `pnpm test` | Run every test; each test file gets its own throwaway Postgres 17 container |
| `pnpm vitest run tests/grants.test.ts` | Run one test file (from `packages/db`) |
| `pnpm typecheck` | Type-check the tests |

## Layout

```text
migrations/
  20261204000001_core.sql    tables, constraints, indexes, item_phases view (LLD §3.1)
  20261204000002_logs.sql    access_logs (monthly partitions), analytics_events, partition upkeep (LLD §3.2)
  20261204000003_roles.sql   app_api role and its grants (LLD §3.3)
  20261204000004_seed.sql    categories and dorm buildings (LLD §3.4)
tests/
  helpers/db.ts              startDatabase() and test-data helpers; exported as @chula-marketplace/db/testing
  migrations.test.ts         up, full rollback, up again; seed contents
  constraints.test.ts        every invariant in LLD §3.5; database side of LLD §14 tests 7, 8, 17, 19
  grants.test.ts             what app_api may and may not do (LLD §14 test 6)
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
* Change the LLD §3 SQL in the same pull request, so the design and the schema stay identical. The `item_phases` view must stay identical to `phaseOf()` in `packages/shared`.
* Add a test for every new constraint or grant.

## Production notes

* The API image copies `packages/db/migrations/` in, and migrations run from it as `app_owner` before each API deploy, after a `pre-deploy` backup (LLD §15.2).
* The `app_api` password is set out of band on the server (`ALTER ROLE app_api PASSWORD ...`), never in a migration.
* The nightly job calls `maintain_access_log_partitions()` as `app_owner`. It keeps partitions for this month and the next two, so inserts into `access_logs` would fail if it stopped running for about two months.
* `docker-compose.yml` here is for local development only; production Postgres runs in the home server's compose project with no published ports.
