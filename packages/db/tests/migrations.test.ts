import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { insertItem, insertUser, migrationsDir, startDatabase, type TestDatabase } from './helpers/db.js';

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

  it('creates every table', async () => {
    expect(await userTables()).toEqual(
      [
        'access_logs', 'analytics_events', 'announcements', 'categories', 'dorm_buildings', 'erasures',
        'item_daily_views', 'item_images', 'item_tags', 'items', 'notification_email_verifications',
        'notification_emails', 'notifications', 'outbox', 'reports', 'sales_history', 'sessions',
        'tags', 'takedown_requests', 'user_avatars', 'user_consents', 'users',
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

  it('copies sold listings already in the database into the sales history, except erased sellers', async () => {
    const seller = await insertUser(c);
    const erased = await insertUser(c);
    const ended = { status: 'SOLD', ended_at: new Date('2026-12-01T03:00:00Z'), contact_links: null };
    const sold = await insertItem(c, seller, { ...ended, title: 'พัดลมตั้งพื้น 16 นิ้ว', price_thb: 350 });
    await insertItem(c, seller, { ...ended, status: 'REMOVED' });
    await insertItem(c, erased, ended);
    await c.query(
      `UPDATE users SET google_id = NULL, email = NULL, display_name = NULL, public_name = NULL,
         status = 'DELETED', deleted_at = NOW() WHERE id = $1`,
      [erased],
    );

    // Roll back the sales_history migration and every later one, then apply them again.
    const salesHistoryIndex = migrationFiles.findIndex((f) => f.endsWith('_sales_history.sql'));
    expect(salesHistoryIndex).toBeGreaterThanOrEqual(0);
    for (let i = salesHistoryIndex; i < migrationFiles.length; i++) db.dbmate('rollback');
    db.dbmate('up');

    const { rows } = await c.query(`SELECT id, seller_id, title, price_thb, sold_at FROM sales_history`);
    expect(rows).toEqual([
      { id: sold, seller_id: seller, title: 'พัดลมตั้งพื้น 16 นิ้ว', price_thb: 350, sold_at: new Date('2026-12-01T03:00:00Z') },
    ]);
  });
});

describe('outbox email topics migration', () => {
  const file = migrationFiles.find((f) => f.endsWith('_outbox_email_topics.sql'))!;

  it('drops queued welcome and listing-removed emails when rolled back, keeping the other rows', async () => {
    expect(file).toBeDefined();
    const laterMigrations = migrationFiles.length - 1 - migrationFiles.indexOf(file);
    await c.query(`DELETE FROM outbox`);
    await c.query(
      `INSERT INTO outbox (topic, payload) VALUES
         ('EMAIL_WELCOME', '{"userId": "u"}'), ('EMAIL_LISTING_REMOVED', '{"itemId": "i"}'),
         ('EMAIL_LISTING_HIDDEN', '{"itemId": "i"}')`,
    );

    for (let i = 0; i <= laterMigrations; i++) db.dbmate('rollback');
    const { rows } = await c.query<{ topic: string }>(`SELECT topic FROM outbox`);
    expect(rows.map((r) => r.topic)).toEqual(['EMAIL_LISTING_HIDDEN']);
    await expect(
      c.query(`INSERT INTO outbox (topic, payload) VALUES ('EMAIL_WELCOME', '{}')`),
    ).rejects.toMatchObject({ constraint: 'outbox_topic_check' });

    db.dbmate('up');
    await c.query(`INSERT INTO outbox (topic, payload) VALUES ('EMAIL_WELCOME', '{}')`);
    await c.query(`DELETE FROM outbox`);
  });
});

describe('email preferences migration', () => {
  const file = migrationFiles.find((f) => f.endsWith('_users_email_preferences.sql'))!;

  it('gives existing users both emails on, and drops the columns when rolled back', async () => {
    expect(file).toBeDefined();
    const laterMigrations = migrationFiles.length - 1 - migrationFiles.indexOf(file);
    for (let i = 0; i <= laterMigrations; i++) db.dbmate('rollback');
    const existing = await insertUser(c);
    const columns = `SELECT column_name FROM information_schema.columns
                     WHERE table_name = 'users' AND column_name LIKE 'email\\_%' ORDER BY 1`;
    expect((await c.query(columns)).rows).toEqual([]);

    db.dbmate('up');
    expect((await c.query(columns)).rows).toEqual([
      { column_name: 'email_expiry_reminders' },
      { column_name: 'email_moderation_notices' },
    ]);
    const { rows } = await c.query(
      `SELECT email_expiry_reminders, email_moderation_notices FROM users WHERE id = $1`,
      [existing],
    );
    expect(rows).toEqual([{ email_expiry_reminders: true, email_moderation_notices: true }]);
  });
});

describe('notification email migration', () => {
  const file = migrationFiles.find((f) => f.endsWith('_notification_email.sql'))!;

  it('drops queued EMAIL_ADDRESS_CODE rows when rolled back, keeping EMAIL_WELCOME ones', async () => {
    expect(file).toBeDefined();
    const laterMigrations = migrationFiles.length - 1 - migrationFiles.indexOf(file);
    await c.query(`DELETE FROM outbox`);
    await c.query(
      `INSERT INTO outbox (topic, payload) VALUES
         ('EMAIL_ADDRESS_CODE', '{"verificationId": "v"}'),
         ('EMAIL_WELCOME', '{"userId": "u"}')`,
    );

    for (let i = 0; i <= laterMigrations; i++) db.dbmate('rollback');
    const { rows } = await c.query<{ topic: string }>(`SELECT topic FROM outbox`);
    expect(rows.map((r) => r.topic)).toEqual(['EMAIL_WELCOME']);
    await expect(
      c.query(`INSERT INTO outbox (topic, payload) VALUES ('EMAIL_ADDRESS_CODE', '{}')`),
    ).rejects.toMatchObject({ constraint: 'outbox_topic_check' });

    db.dbmate('up');
    await c.query(`INSERT INTO outbox (topic, payload) VALUES ('EMAIL_ADDRESS_CODE', '{}')`);
    await c.query(`DELETE FROM outbox`);
  });
});

describe('seed data', () => {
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
