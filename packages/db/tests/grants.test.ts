// What the API's database role may and may not do.
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  INSUFFICIENT_PRIVILEGE,
  expectPgError,
  insertItem,
  insertUser,
  startDatabase,
  type TestDatabase,
} from './helpers/db.js';

let db: TestDatabase;
let owner: pg.Client;
let api: pg.Client;
let userId: string;
let itemId: string;

beforeAll(async () => {
  db = await startDatabase();
  owner = await db.connect();
  userId = await insertUser(owner);
  itemId = await insertItem(owner, userId);
  await owner.query(`INSERT INTO erasures (user_id, google_id, email) VALUES ($1, 'g-erased', 'erased@example.com')`, [
    randomUUID(),
  ]);

  // Log in as app_api for real, the way the API process does.
  await owner.query(`ALTER ROLE app_api PASSWORD 'test-only'`);
  api = new pg.Client({
    host: db.container.getHost(),
    port: db.container.getPort(),
    database: 'marketplace',
    user: 'app_api',
    password: 'test-only',
  });
  await api.connect();
});

afterAll(async () => {
  await api?.end();
  await owner?.end();
  await db?.container.stop();
});

describe('access logs (Computer Crime Act record)', () => {
  it('can be written and read through the partitioned parent', async () => {
    await api.query(
      `INSERT INTO access_logs (event_type, actor_type, actor_id, target_id, ip_address, metadata)
       VALUES ('CONTACT_VIEWED', 'USER', $1, $2, '203.0.113.7', '{"requestId":"r1"}')`,
      [userId, itemId],
    );
    const { rows } = await api.query(`SELECT event_type FROM access_logs WHERE actor_id = $1`, [userId]);
    expect(rows).toEqual([{ event_type: 'CONTACT_VIEWED' }]);
  });

  it('can never be changed or deleted', async () => {
    await expectPgError(api.query(`UPDATE access_logs SET ip_address = NULL`), INSUFFICIENT_PRIVILEGE);
    await expectPgError(api.query(`DELETE FROM access_logs`), INSUFFICIENT_PRIVILEGE);
    await expectPgError(api.query(`TRUNCATE access_logs`), INSUFFICIENT_PRIVILEGE);
  });

  it('can not be changed through a partition either', async () => {
    const { rows } = await owner.query<{ relname: string }>(
      `SELECT c.relname FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
       WHERE i.inhparent = 'access_logs'::regclass LIMIT 1`,
    );
    await expectPgError(api.query(`DELETE FROM ${rows[0]!.relname}`), INSUFFICIENT_PRIVILEGE);
  });

  it('can not run partition maintenance (nightly job only)', async () => {
    await expectPgError(api.query(`SELECT maintain_access_log_partitions()`), INSUFFICIENT_PRIVILEGE);
  });
});

describe('erasures', () => {
  it('can be written but never read', async () => {
    await api.query(`INSERT INTO erasures (user_id, google_id, email) VALUES ($1, 'g-2', 'gone@example.com')`, [randomUUID()]);
    await expectPgError(api.query(`SELECT * FROM erasures`), INSUFFICIENT_PRIVILEGE);
    await expectPgError(api.query(`DELETE FROM erasures`), INSUFFICIENT_PRIVILEGE);
  });
});

describe('users and items', () => {
  it('can be updated but never hard-deleted', async () => {
    await api.query(`UPDATE items SET description = 'ใช้งานได้ปกติ', updated_at = NOW() WHERE id = $1`, [itemId]);
    await expectPgError(api.query(`DELETE FROM items WHERE id = $1`, [itemId]), INSUFFICIENT_PRIVILEGE);
    await expectPgError(api.query(`DELETE FROM users WHERE id = $1`, [userId]), INSUFFICIENT_PRIVILEGE);
  });

  it('may read and change a user\'s email preferences', async () => {
    await api.query(
      `UPDATE users SET email_expiry_reminders = FALSE, email_moderation_notices = FALSE WHERE id = $1`,
      [userId],
    );
    const { rows } = await api.query(
      `SELECT email_expiry_reminders, email_moderation_notices FROM users WHERE id = $1`,
      [userId],
    );
    expect(rows).toEqual([{ email_expiry_reminders: false, email_moderation_notices: false }]);
    await api.query(`UPDATE users SET email_expiry_reminders = TRUE, email_moderation_notices = TRUE WHERE id = $1`, [userId]);
  });

  it('reads lifecycle phases through the item_phases view', async () => {
    const { rows } = await api.query(`SELECT phase FROM item_phases WHERE id = $1`, [itemId]);
    expect(rows).toEqual([{ phase: 'LIVE' }]);
  });
});

describe('other tables', () => {
  it('may write anonymous analytics but not read them', async () => {
    await api.query(`INSERT INTO analytics_events (event_type, metadata) VALUES ('SEARCH_PERFORMED', '{"resultCount":0}')`);
    await expectPgError(api.query(`SELECT * FROM analytics_events`), INSUFFICIENT_PRIVILEGE);
  });

  it('may read but not change categories and dorms', async () => {
    const { rows } = await api.query(`SELECT count(*)::int AS n FROM categories`);
    expect(rows[0]).toEqual({ n: 11 });
    await expectPgError(api.query(`UPDATE categories SET is_active = FALSE`), INSUFFICIENT_PRIVILEGE);
    await expectPgError(api.query(`INSERT INTO dorm_buildings (slug, name_th, short_name_th, name_en) VALUES ('x', 'x', 'x', 'x')`), INSUFFICIENT_PRIVILEGE);
  });

  it('may add tags but not delete them (the nightly job does)', async () => {
    await api.query(`INSERT INTO tags (name) VALUES ('มือสอง') ON CONFLICT (name) DO NOTHING`);
    await expectPgError(api.query(`DELETE FROM tags`), INSUFFICIENT_PRIVILEGE);
  });

  it('may record takedown requests, using the code sequence', async () => {
    const { rows } = await api.query<{ code: string }>(
      `INSERT INTO takedown_requests (received_at, channel, requester, grounds, reference, item_id, item_title, recorded_by)
       VALUES (NOW(), 'LETTER', 'AUTHORITY', 'ILLEGAL_ITEM', 'หนังสือที่ 0001/2569', $1, 'ยาแก้ปวด', $2)
       RETURNING code`,
      [itemId, userId],
    );
    expect(rows[0]!.code).toMatch(/^TD-\d{4}$/);
  });

  it('may delete sessions and outbox rows', async () => {
    await api.query(
      `INSERT INTO sessions (user_id, token_hash, created_ip, last_ip, expires_at)
       VALUES ($1, $2, '203.0.113.7', '203.0.113.7', NOW() + INTERVAL '30 days')`,
      [userId, randomUUID()],
    );
    await api.query(`DELETE FROM sessions WHERE user_id = $1`, [userId]);
    await api.query(`INSERT INTO outbox (topic, payload) VALUES ('SEARCH_SYNC', $1)`, [{ itemId }]);
    await api.query(`DELETE FROM outbox WHERE topic = 'SEARCH_SYNC'`);
  });

  it('can not create tables or change the schema', async () => {
    await expectPgError(api.query(`CREATE TABLE sneaky (id int)`), INSUFFICIENT_PRIVILEGE);
    await expectPgError(api.query(`ALTER TABLE items DROP CONSTRAINT items_ended_have_no_contacts`), INSUFFICIENT_PRIVILEGE);
  });
});

describe('sales history', () => {
  it('may be read, added and deleted, but never changed', async () => {
    const id = randomUUID();
    await api.query(
      `INSERT INTO sales_history (id, seller_id, title, price_thb, sold_at) VALUES ($1, $2, 'ตู้เย็นมินิ Sharp', 1500, NOW())`,
      [id, userId],
    );
    const { rows } = await api.query(`SELECT title FROM sales_history WHERE id = $1`, [id]);
    expect(rows).toEqual([{ title: 'ตู้เย็นมินิ Sharp' }]);
    await expectPgError(api.query(`UPDATE sales_history SET price_thb = 1 WHERE id = $1`, [id]), INSUFFICIENT_PRIVILEGE);
    await api.query(`DELETE FROM sales_history WHERE id = $1`, [id]);
  });
});

describe('notification emails', () => {
  it('may read, insert, update and delete in both tables', async () => {
    const verificationId = randomUUID();
    await api.query(
      `INSERT INTO notification_emails (user_id, email) VALUES ($1, 'first@example.com')`,
      [userId],
    );
    expect(
      (await api.query(`SELECT email FROM notification_emails WHERE user_id = $1`, [userId])).rows,
    ).toEqual([{ email: 'first@example.com' }]);
    await api.query(`UPDATE notification_emails SET email = 'second@example.com' WHERE user_id = $1`, [userId]);
    await api.query(`DELETE FROM notification_emails WHERE user_id = $1`, [userId]);

    await api.query(
      `INSERT INTO notification_email_verifications (id, user_id, email, expires_at)
       VALUES ($1, $2, 'pending@example.com', NOW() + INTERVAL '10 minutes')`,
      [verificationId, userId],
    );
    expect(
      (await api.query(`SELECT email FROM notification_email_verifications WHERE id = $1`, [verificationId])).rows,
    ).toEqual([{ email: 'pending@example.com' }]);
    await api.query(
      `UPDATE notification_email_verifications SET attempts = 1 WHERE id = $1`,
      [verificationId],
    );
    await api.query(`DELETE FROM notification_email_verifications WHERE id = $1`, [verificationId]);
  });
});

describe('notifications', () => {
  it('may select, insert, delete, and update only read_at', async () => {
    const otherItemId = await insertItem(owner, userId);
    const { rows } = await api.query<{ id: string }>(
      `INSERT INTO notifications (item_id, kind) VALUES ($1, 'LISTING_EXPIRED') RETURNING id`,
      [itemId],
    );
    const notificationId = rows[0]!.id;

    expect(
      (await api.query(`SELECT kind, read_at FROM notifications WHERE id = $1`, [notificationId])).rows,
    ).toEqual([{ kind: 'LISTING_EXPIRED', read_at: null }]);

    await api.query(`UPDATE notifications SET read_at = NOW() WHERE id = $1`, [notificationId]);

    await expectPgError(
      api.query(`UPDATE notifications SET kind = 'LISTING_HIDDEN' WHERE id = $1`, [notificationId]),
      INSUFFICIENT_PRIVILEGE,
    );
    await expectPgError(
      api.query(`UPDATE notifications SET item_id = $2 WHERE id = $1`, [notificationId, otherItemId]),
      INSUFFICIENT_PRIVILEGE,
    );

    await api.query(`DELETE FROM notifications WHERE id = $1`, [notificationId]);
  });
});
