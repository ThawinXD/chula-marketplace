import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startDatabase, type TestDatabase } from './helpers/db.js';

const migrationsDir = path.resolve(import.meta.dirname, '..', 'db', 'migrations');
const migrationFiles = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();

let db: TestDatabase;
let c: pg.Client;

beforeAll(async () => {
  db = await startDatabase();
  c = await db.connect();
});

afterAll(async () => {
  await c?.end();
  await db?.container.stop();
});

/** Tables in the public schema, without dbmate's own table and without log partitions. */
async function userTables(): Promise<string[]> {
  const { rows } = await c.query<{ relname: string }>(
    `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relispartition
       AND c.relname <> 'schema_migrations'
     ORDER BY 1`,
  );
  return rows.map((r) => r.relname);
}

describe('migration files', () => {
  it.each(migrationFiles)('%s has an up and a down section', (file) => {
    const sql = readFileSync(path.join(migrationsDir, file), 'utf8');
    expect(sql).toMatch(/^-- migrate:up$/m);
    expect(sql).toMatch(/^-- migrate:down$/m);
  });
});

describe('dbmate', () => {
  it('applies every migration on an empty database', () => {
    const status = db.dbmate('status');
    expect(status).toContain(`Applied: ${migrationFiles.length}`);
    expect(status).toContain('Pending: 0');
  });

  it('creates every table from LLD §3.1 and §3.2', async () => {
    expect(await userTables()).toEqual(
      [
        'access_logs', 'analytics_events', 'announcements', 'categories', 'dorm_buildings', 'erasures',
        'item_daily_views', 'item_images', 'item_tags', 'items', 'outbox', 'reports', 'sessions', 'tags',
        'takedown_requests', 'user_avatars', 'user_consents', 'users',
      ].sort(),
    );
  });

  it('rolls every migration back to an empty schema, then applies them again', async () => {
    for (let i = 0; i < migrationFiles.length; i++) db.dbmate('rollback');

    expect(await userTables()).toEqual([]);
    const role = await c.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_api'`);
    expect(role.rowCount).toBe(0);
    const fn = await c.query(`SELECT 1 FROM pg_proc WHERE proname = 'maintain_access_log_partitions'`);
    expect(fn.rowCount).toBe(0);

    db.dbmate('up');
    expect(db.dbmate('status')).toContain('Pending: 0');
  });
});

describe('seed data (LLD §3.4)', () => {
  it('has the 11 categories in display order, with "other" last', async () => {
    const { rows } = await c.query<{ slug: string }>(`SELECT slug FROM categories ORDER BY sort_order`);
    expect(rows.map((r) => r.slug)).toEqual([
      'electronics', 'appliances', 'furniture', 'books', 'clothing', 'shoes',
      'bags', 'beauty', 'kitchen', 'sports', 'other',
    ]);
  });

  it('has the 6 dorm buildings, all active', async () => {
    const { rows } = await c.query<{ slug: string; is_active: boolean }>(
      `SELECT slug, is_active FROM dorm_buildings ORDER BY sort_order`,
    );
    expect(rows.map((r) => r.slug)).toEqual(['champi', 'champa', 'phutson', 'phuttan', 'chuanchom', 'other']);
    expect(rows.every((r) => r.is_active)).toBe(true);
  });

  it('stores Thai names NFC-normalized', async () => {
    const { rows } = await c.query<{ name_th: string; short_name_th: string }>(
      `SELECT name_th, short_name_th FROM categories UNION ALL SELECT name_th, short_name_th FROM dorm_buildings`,
    );
    for (const r of rows) {
      expect(r.name_th).toBe(r.name_th.normalize('NFC'));
      expect(r.short_name_th).toBe(r.short_name_th.normalize('NFC'));
    }
  });
});
