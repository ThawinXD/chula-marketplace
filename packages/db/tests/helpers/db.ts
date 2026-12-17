import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import pg from 'pg';
import { expect } from 'vitest';

// Exported as @chula-marketplace/db/testing, so the API's integration tests get the same
// migrated database. Paths are absolute so it works from any package's working directory.
const require = createRequire(import.meta.url);
const dbmateCli = path.join(path.dirname(require.resolve('dbmate/package.json')), 'dist', 'cli.js');
const packageRoot = path.resolve(import.meta.dirname, '..', '..');

/** The migrations folder (packages/db/migrations). */
export const migrationsDir = path.join(packageRoot, 'migrations');

export interface TestDatabase {
  container: StartedPostgreSqlContainer;
  /** Connection URL as app_owner (migrations, nightly job, restores). */
  url: string;
  /** Connection URL as app_api (the least-privilege API role). */
  apiUrl: string;
  /** Opens a new connection as app_owner. Close it with `end()`. */
  connect(): Promise<pg.Client>;
  /** Runs the real dbmate CLI against this database, e.g. dbmate('up'). */
  dbmate(...args: string[]): string;
}

/** Starts a fresh PostgreSQL 17 container (same image as production) and applies every migration. */
export async function startDatabase(): Promise<TestDatabase> {
  const container = await new PostgreSqlContainer('postgres:17')
    .withDatabase('marketplace')
    .withUsername('app_owner')
    .withPassword('test-only')
    .withEnvironment({ TZ: 'UTC', PGTZ: 'UTC' })
    .start();
  const url = `${container.getConnectionUri()}?sslmode=disable`;
  const apiUrl = `postgres://app_api:test-only@${container.getHost()}:${container.getPort()}/marketplace?sslmode=disable`;

  const db: TestDatabase = {
    container,
    url,
    apiUrl,
    async connect() {
      const client = new pg.Client({ connectionString: container.getConnectionUri() });
      await client.connect();
      return client;
    },
    dbmate(...args) {
      // The flags override anything in a local .env file.
      return execFileSync(
        process.execPath,
        [dbmateCli, '--url', url, '--migrations-dir', migrationsDir, '--no-dump-schema', ...args],
        { cwd: packageRoot, encoding: 'utf8' },
      );
    },
  };
  db.dbmate('up');
  const owner = await db.connect();
  try {
    await owner.query(`ALTER ROLE app_api PASSWORD 'test-only'`);
  } finally {
    await owner.end();
  }
  return db;
}

/** Asserts that a query fails with the given SQLSTATE and, optionally, the given constraint. */
export async function expectPgError(
  query: Promise<unknown>,
  code: string,
  constraint?: string,
): Promise<void> {
  const error = await query.then(
    () => undefined,
    (e: unknown) => e as pg.DatabaseError,
  );
  expect(error, 'expected the query to fail').toBeDefined();
  expect({ code: error?.code, constraint: error?.constraint }).toEqual({
    code,
    constraint: constraint ?? error?.constraint,
  });
}

export const CHECK_VIOLATION = '23514';
export const NOT_NULL_VIOLATION = '23502';
export const UNIQUE_VIOLATION = '23505';
export const EXCLUSION_VIOLATION = '23P01';
export const INSUFFICIENT_PRIVILEGE = '42501';

let googleSeq = 0;

/** Inserts an active user and returns its id. */
export async function insertUser(c: pg.Client, fields: Record<string, unknown> = {}): Promise<string> {
  googleSeq += 1;
  return insertRow(c, 'users', {
    google_id: `google-${googleSeq}-${randomUUID()}`,
    email: `user${googleSeq}@student.chula.ac.th`,
    display_name: 'ณัฐ สมใจ',
    public_name: 'ณัฐ ส.',
    ...fields,
  });
}

/** Inserts a live listing (14 days left) and returns its id. */
export async function insertItem(
  c: pg.Client,
  sellerId: string,
  fields: Record<string, unknown> = {},
): Promise<string> {
  const { rows } = await c.query<{ id: number }>(`SELECT id FROM categories WHERE slug = 'other'`);
  return insertRow(c, 'items', {
    id: randomUUID(),
    seller_id: sellerId,
    category_id: rows[0]!.id,
    title: 'ตู้เย็นมินิ Sharp',
    price_thb: 1500,
    contact_links: { line: 'nat.s' },
    expires_at: new Date(Date.now() + 14 * 24 * 3600 * 1000),
    ...fields,
  });
}

/** Inserts one row from a column → value map and returns its id. */
export async function insertRow(c: pg.Client, table: string, fields: Record<string, unknown>): Promise<string> {
  const columns = Object.keys(fields);
  const values = Object.values(fields).map((v) =>
    v !== null && typeof v === 'object' && !(v instanceof Date) ? JSON.stringify(v) : v,
  );
  const placeholders = columns.map((_, i) => `$${i + 1}`);
  const { rows } = await c.query<{ id: string }>(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING id`,
    values,
  );
  return rows[0]!.id;
}
