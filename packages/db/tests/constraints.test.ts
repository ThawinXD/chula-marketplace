// Invariants the database enforces.
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CHECK_VIOLATION,
  EXCLUSION_VIOLATION,
  NOT_NULL_VIOLATION,
  UNIQUE_VIOLATION,
  expectPgError,
  insertItem,
  insertRow,
  insertUser,
  startDatabase,
  type TestDatabase,
} from './helpers/db.js';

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

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const inDays = (d: number) => new Date(Date.now() + d * DAY);

describe('users', () => {
  it('lets an erasure clear every personal field (users_deleted_have_no_pii)', async () => {
    const id = await insertUser(c, { custom_name: 'นัท', default_contact_links: { line: 'nat.s' } });
    await c.query(
      `UPDATE users SET google_id = NULL, email = NULL, display_name = NULL, public_name = NULL,
         custom_name = NULL, default_dorm_building_id = NULL, default_contact_links = NULL,
         avatar_url = NULL, status = 'DELETED', deleted_at = NOW()
       WHERE id = $1`,
      [id],
    );
  });

  it('rejects a deleted user that still has personal data', async () => {
    const id = await insertUser(c);
    await expectPgError(
      c.query(`UPDATE users SET google_id = NULL, status = 'DELETED', deleted_at = NOW() WHERE id = $1`, [id]),
      CHECK_VIOLATION,
      'users_deleted_have_no_pii',
    );
  });

  it('turns both optional emails on by default, and keeps the choice through an erasure', async () => {
    const id = await insertUser(c);
    const fresh = await c.query(
      `SELECT email_expiry_reminders, email_moderation_notices FROM users WHERE id = $1`,
      [id],
    );
    expect(fresh.rows).toEqual([{ email_expiry_reminders: true, email_moderation_notices: true }]);
    await c.query(`UPDATE users SET email_moderation_notices = FALSE WHERE id = $1`, [id]);
    await c.query(
      `UPDATE users SET google_id = NULL, email = NULL, display_name = NULL, public_name = NULL,
         avatar_url = NULL, status = 'DELETED', deleted_at = NOW()
       WHERE id = $1`,
      [id],
    );
    await expectPgError(
      c.query(`UPDATE users SET email_expiry_reminders = NULL WHERE id = $1`, [id]),
      NOT_NULL_VIOLATION,
    );
  });

  it('rejects a live user without a Google identity', async () => {
    await expectPgError(insertUser(c, { google_id: null }), CHECK_VIOLATION, 'users_live_have_identity');
  });

  it('requires a ban reason exactly while banned', async () => {
    const id = await insertUser(c);
    await expectPgError(
      c.query(`UPDATE users SET status = 'BANNED' WHERE id = $1`, [id]),
      CHECK_VIOLATION,
      'users_banned_have_reason',
    );
    await c.query(`UPDATE users SET status = 'BANNED', banned_reason = 'SCAM' WHERE id = $1`, [id]);
    await expectPgError(
      c.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [id]),
      CHECK_VIOLATION,
      'users_banned_have_reason',
    );
    await expectPgError(
      c.query(
        `UPDATE users SET google_id = NULL, email = NULL, display_name = NULL, public_name = NULL,
           custom_name = NULL, default_dorm_building_id = NULL, default_contact_links = NULL,
           avatar_url = NULL, status = 'DELETED', deleted_at = NOW()
         WHERE id = $1`,
        [id],
      ),
      CHECK_VIOLATION,
      'users_banned_have_reason',
    );
    await c.query(
      `UPDATE users SET google_id = NULL, email = NULL, display_name = NULL, public_name = NULL,
         custom_name = NULL, default_dorm_building_id = NULL, default_contact_links = NULL,
         avatar_url = NULL, banned_reason = NULL, status = 'DELETED', deleted_at = NOW()
       WHERE id = $1`,
      [id],
    );
  });

  it('counts name lengths in code points', async () => {
    // 'ที่' is three code points but one grapheme, so 7 × 'ที่' = 21 code points > 20.
    await expectPgError(insertUser(c, { custom_name: 'ที่'.repeat(7) }), CHECK_VIOLATION, 'users_custom_name_check');
    await insertUser(c, { custom_name: 'ที่'.repeat(6) + 'ab' });
  });
});

describe('items', () => {
  let seller: string;
  beforeAll(async () => {
    seller = await insertUser(c);
  });

  it('rejects a live listing without contact links', async () => {
    await expectPgError(insertItem(c, seller, { contact_links: null }), CHECK_VIOLATION, 'items_live_have_contacts');
  });

  it('requires ended_at exactly when the status is final', async () => {
    const id = await insertItem(c, seller);
    await expectPgError(
      c.query(`UPDATE items SET status = 'SOLD', contact_links = NULL WHERE id = $1`, [id]),
      CHECK_VIOLATION,
      'items_ended_iff_final',
    );
    await expectPgError(
      insertItem(c, seller, { ended_at: new Date() }),
      CHECK_VIOLATION,
      'items_ended_iff_final',
    );
  });

  it('rejects contact links on an ended listing unless it is on legal hold', async () => {
    const id = await insertItem(c, seller);
    await c.query(`UPDATE items SET status = 'SOLD', ended_at = NOW(), contact_links = NULL WHERE id = $1`, [id]);
    await expectPgError(
      c.query(`UPDATE items SET contact_links = '{"line":"nat.s"}' WHERE id = $1`, [id]),
      CHECK_VIOLATION,
      'items_ended_have_no_contacts',
    );
    // Ending a listing without clearing its links fails too.
    const live = await insertItem(c, seller);
    await expectPgError(
      c.query(`UPDATE items SET status = 'REMOVED', ended_at = NOW() WHERE id = $1`, [live]),
      CHECK_VIOLATION,
      'items_ended_have_no_contacts',
    );

    // A held listing may keep them (evidence for a scam report).
    const held = await insertItem(c, seller, {
      legal_hold: true, legal_hold_reason: 'SCAM_EVIDENCE', legal_hold_since: new Date(),
    });
    await c.query(`UPDATE items SET status = 'REMOVED_BY_ADMIN', removal_reason = 'SCAM', ended_at = NOW() WHERE id = $1`, [held]);
  });

  it('requires a removal reason exactly for admin removals', async () => {
    const id = await insertItem(c, seller);
    await expectPgError(
      c.query(`UPDATE items SET status = 'REMOVED_BY_ADMIN', ended_at = NOW(), contact_links = NULL WHERE id = $1`, [id]),
      CHECK_VIOLATION,
      'items_removed_have_reason',
    );
    await expectPgError(
      c.query(`UPDATE items SET status = 'SOLD', ended_at = NOW(), contact_links = NULL, removal_reason = 'SPAM' WHERE id = $1`, [id]),
      CHECK_VIOLATION,
      'items_removed_have_reason',
    );
    await c.query(
      `UPDATE items SET status = 'REMOVED_BY_ADMIN', ended_at = NOW(), contact_links = NULL, removal_reason = 'SELLER_BANNED' WHERE id = $1`,
      [id],
    );
  });

  it('requires a reason and a start time for every legal hold', async () => {
    const id = await insertItem(c, seller);
    await expectPgError(
      c.query(`UPDATE items SET legal_hold = TRUE WHERE id = $1`, [id]),
      CHECK_VIOLATION,
      'items_hold_has_reason',
    );
    await expectPgError(
      c.query(`UPDATE items SET legal_hold = TRUE, legal_hold_reason = 'BAN_REVIEW' WHERE id = $1`, [id]),
      CHECK_VIOLATION,
      'items_hold_has_reason',
    );
    await expectPgError(
      c.query(`UPDATE items SET legal_hold_reason = 'BAN_REVIEW', legal_hold_since = NOW() WHERE id = $1`, [id]),
      CHECK_VIOLATION,
      'items_hold_has_reason',
    );
    await c.query(`UPDATE items SET legal_hold = TRUE, legal_hold_reason = 'BAN_REVIEW', legal_hold_since = NOW() WHERE id = $1`, [id]);
  });

  it('counts the title in code points (3–80)', async () => {
    const eighty = 'ที่'.repeat(26) + 'ab'; // 26 × 3 + 2 = 80 code points, 28 graphemes
    await insertItem(c, seller, { title: eighty });
    await expectPgError(insertItem(c, seller, { title: eighty + 'c' }), CHECK_VIOLATION, 'items_title_check');
    await expectPgError(insertItem(c, seller, { title: 'ab' }), CHECK_VIOLATION, 'items_title_check');
  });

  it('keeps prices between 0 and 1,000,000 THB', async () => {
    await insertItem(c, seller, { price_thb: 0 });
    await expectPgError(insertItem(c, seller, { price_thb: -1 }), CHECK_VIOLATION, 'items_price_thb_check');
    await expectPgError(insertItem(c, seller, { price_thb: 1_000_001 }), CHECK_VIOLATION, 'items_price_thb_check');
  });

  it('only accepts JSON objects as contact links', async () => {
    await expectPgError(insertItem(c, seller, { contact_links: ['nat.s'] }), CHECK_VIOLATION, 'items_contact_links_check');
  });
});

describe('images and profile photos', () => {
  let item: string;
  let user: string;
  beforeAll(async () => {
    user = await insertUser(c);
    item = await insertItem(c, user);
  });

  function image(fields: Record<string, unknown> = {}) {
    const id = randomUUID();
    return insertRow(c, 'item_images', {
      id, item_id: item, object_key: `items/${item}/${id}-full.webp`, thumb_key: `items/${item}/${id}-thumb.webp`,
      width: 1600, height: 1200, display_order: 1, ...fields,
    });
  }

  it('requires a retry time for a pending purge and a timestamp for a finished one', async () => {
    await expectPgError(image({ purge_status: 'PENDING' }), CHECK_VIOLATION, 'item_images_pending_scheduled');
    await expectPgError(image({ purge_status: 'PURGED' }), CHECK_VIOLATION, 'item_images_purged_stamped');
    await expectPgError(image({ purged_at: new Date() }), CHECK_VIOLATION, 'item_images_purged_stamped');
    await image({ purge_status: 'PENDING', next_attempt_at: new Date() });
  });

  it('allows photo positions 1 to 10 per listing', async () => {
    await image({ display_order: 10 });
    await expectPgError(image({ display_order: 11 }), CHECK_VIOLATION, 'item_images_display_order_check');
    await expectPgError(image({ display_order: 0 }), CHECK_VIOLATION, 'item_images_display_order_check');
  });

  it('allows one current profile photo per user (user_avatars_one_current)', async () => {
    const avatar = () => {
      const id = randomUUID();
      return insertRow(c, 'user_avatars', { id, user_id: user, object_key: `avatars/${id}.webp` });
    };
    const first = await avatar();
    await expectPgError(avatar(), UNIQUE_VIOLATION, 'user_avatars_one_current');

    // Replacing: the old photo moves to the purge queue in the same transaction.
    await c.query('BEGIN');
    await c.query(`UPDATE user_avatars SET purge_status = 'PENDING', next_attempt_at = NOW() WHERE id = $1`, [first]);
    await avatar();
    await c.query('COMMIT');
  });
});

describe('reports', () => {
  it('allows one report per reporter per listing, but any number from erased reporters', async () => {
    const seller = await insertUser(c);
    const reporter = await insertUser(c);
    const item = await insertItem(c, seller);
    const report = (reporterId: string | null) =>
      insertRow(c, 'reports', { item_id: item, reporter_id: reporterId, reason: 'SCAM', counts_toward_autohide: true });

    await report(reporter);
    await expectPgError(report(reporter), UNIQUE_VIOLATION, 'reports_one_per_reporter');
    await report(null);
    await report(null);
  });
});

describe('takedown register', () => {
  const takedown = (fields: Record<string, unknown> = {}) =>
    insertRow(c, 'takedown_requests', {
      received_at: new Date(), channel: 'EMAIL', requester: 'RIGHTS_HOLDER', grounds: 'IP_INFRINGEMENT',
      reference: 'Re: listing copy of textbook', item_id: randomUUID(), item_title: 'ชีทสรุป Calculus',
      recorded_by: randomUUID(), ...fields,
    });

  it('numbers requests TD-0001, TD-0002, …', async () => {
    const id = await takedown();
    const { rows } = await c.query<{ code: string }>(`SELECT code FROM takedown_requests WHERE id = $1`, [id]);
    expect(rows[0]!.code).toMatch(/^TD-\d{4,}$/);
  });

  it('records who decided and when exactly once a request is decided', async () => {
    await expectPgError(takedown({ status: 'REMOVED' }), CHECK_VIOLATION, 'takedowns_decided_once');
    await expectPgError(
      takedown({ decided_at: new Date(), decided_by: randomUUID() }),
      CHECK_VIOLATION,
      'takedowns_decided_once',
    );
    await takedown({ status: 'REMOVED', decided_at: new Date(), decided_by: randomUUID() });
  });

  it('requires a reason exactly for rejections', async () => {
    const decided = { decided_at: new Date(), decided_by: randomUUID() };
    await expectPgError(takedown({ status: 'REJECTED', ...decided }), CHECK_VIOLATION, 'takedowns_rejects_have_reason');
    await expectPgError(
      takedown({ status: 'REMOVED', reject_reason: 'OTHER', ...decided }),
      CHECK_VIOLATION,
      'takedowns_rejects_have_reason',
    );
    await takedown({ status: 'REJECTED', reject_reason: 'NOT_UNLAWFUL', ...decided });
  });

  it('caps the reference at 120 code points', async () => {
    await expectPgError(takedown({ reference: 'x'.repeat(121) }), CHECK_VIOLATION, 'takedown_requests_reference_check');
  });
});

describe('announcements', () => {
  // Each test uses its own far-future window so tests don't overlap one another.
  let base = 400;
  const nextWindow = () => {
    base += 40;
    return { starts_at: inDays(base), ends_at: inDays(base + 3) };
  };
  const announce = (fields: Record<string, unknown> = {}, client: pg.Client = c) =>
    insertRow(client, 'announcements', {
      message: 'ระบบจะปิดปรับปรุงคืนวันเสาร์ 22:00–23:00 น.', tone: 'WARNING', dismissible: false,
      created_by: randomUUID(), ...nextWindow(), ...fields,
    });

  it('rejects a window that overlaps a live or scheduled one', async () => {
    const window = nextWindow();
    const first = await announce(window);
    await expectPgError(
      announce({ starts_at: new Date(window.starts_at.getTime() + DAY), ends_at: new Date(window.ends_at.getTime() + DAY) }),
      EXCLUSION_VIOLATION,
      'announcements_one_at_a_time',
    );
    // Back to back is fine: the window is [starts_at, ends_at).
    await announce({ starts_at: window.ends_at, ends_at: new Date(window.ends_at.getTime() + DAY) });
    expect(first).toBeTruthy();
  });

  it('lets a cancelled announcement free its window', async () => {
    const window = nextWindow();
    const first = await announce(window);
    await c.query(`UPDATE announcements SET cancelled_at = NOW(), ended_by = created_by WHERE id = $1`, [first]);
    await announce(window);
  });

  it('keeps exactly one of two overlapping announcements created at once', async () => {
    const window = nextWindow();
    const [a, b] = [await db.connect(), await db.connect()];
    try {
      await a.query('BEGIN');
      await b.query('BEGIN');
      await announce(window, a);
      const second = announce(window, b); // blocks until a commits
      second.catch(() => {}); // it may fail before the assertion below attaches its handler
      await a.query('COMMIT');
      await expectPgError(second, EXCLUSION_VIOLATION, 'announcements_one_at_a_time');
      await b.query('ROLLBACK');
    } finally {
      await a.end();
      await b.end();
    }
    const { rows } = await c.query(
      `SELECT 1 FROM announcements WHERE starts_at = $1 AND cancelled_at IS NULL`,
      [window.starts_at],
    );
    expect(rows).toHaveLength(1);
  });

  it('limits the message to one line of at most 120 code points', async () => {
    await announce({ message: 'ก'.repeat(120) });
    await expectPgError(announce({ message: 'ก'.repeat(121) }), CHECK_VIOLATION, 'announcements_message_check');
    await expectPgError(announce({ message: 'บรรทัดแรก\nบรรทัดสอง' }), CHECK_VIOLATION, 'announcements_message_check');
    await expectPgError(announce({ message: 'บรรทัดแรก\rบรรทัดสอง' }), CHECK_VIOLATION, 'announcements_message_check');
    await expectPgError(announce({ message: '' }), CHECK_VIOLATION, 'announcements_message_check');
  });

  it.each(['https://www.chula.ac.th/news', '/sell', '/items/123'])('accepts the link %s', async (link) => {
    await announce({ link_url: link });
  });

  it.each(['javascript:alert(1)', '//evil.example', '/\\evil.example', 'http://example.com', `https://${'a'.repeat(200)}`])(
    'rejects the link %s',
    async (link) => {
      await expectPgError(announce({ link_url: link }), CHECK_VIOLATION, 'announcements_link_url_check');
    },
  );

  it('limits the window to 30 days and requires it to end after it starts', async () => {
    const start = inDays(2000);
    await expectPgError(
      announce({ starts_at: start, ends_at: new Date(start.getTime() + 30 * DAY + 1000) }),
      CHECK_VIOLATION,
      'announcements_window',
    );
    await expectPgError(announce({ starts_at: start, ends_at: start }), CHECK_VIOLATION, 'announcements_window');
  });

  it('only allows cancelling before the start', async () => {
    const window = nextWindow();
    await expectPgError(
      announce({ ...window, cancelled_at: new Date(window.starts_at.getTime() + HOUR) }),
      CHECK_VIOLATION,
      'announcements_cancel_before_start',
    );
  });
});

describe('sales history', () => {
  const sale = (sellerId: string, fields: Record<string, unknown> = {}) =>
    insertRow(c, 'sales_history', {
      id: randomUUID(),
      seller_id: sellerId,
      title: 'พัดลมตั้งพื้น 16 นิ้ว',
      price_thb: 350,
      sold_at: new Date(),
      ...fields,
    });

  it('keeps a title and price within the listing limits', async () => {
    const seller = await insertUser(c);
    await sale(seller);
    await expectPgError(sale(seller, { price_thb: 1_000_001 }), CHECK_VIOLATION, 'sales_history_price_thb_check');
    await expectPgError(sale(seller, { title: 'ab' }), CHECK_VIOLATION, 'sales_history_title_check');
  });

  it('is cleared when the seller is erased (users_erasure_clears_sales_history)', async () => {
    const seller = await insertUser(c);
    const other = await insertUser(c);
    await sale(seller);
    await sale(seller, { title: 'หนังสือแคลคูลัส 1' });
    await sale(other);
    await c.query(
      `UPDATE users SET google_id = NULL, email = NULL, display_name = NULL, public_name = NULL,
         custom_name = NULL, default_dorm_building_id = NULL, default_contact_links = NULL,
         avatar_url = NULL, status = 'DELETED', deleted_at = NOW()
       WHERE id = $1`,
      [seller],
    );
    const count = async (id: string) =>
      (await c.query<{ n: number }>(`SELECT count(*)::int AS n FROM sales_history WHERE seller_id = $1`, [id])).rows[0]!.n;
    expect(await count(seller)).toBe(0);
    expect(await count(other)).toBe(1);
  });

  it('goes with the users row when the nightly job deletes it', async () => {
    const seller = await insertUser(c);
    await sale(seller);
    await c.query(`DELETE FROM users WHERE id = $1`, [seller]);
    const { rows } = await c.query(`SELECT 1 FROM sales_history WHERE seller_id = $1`, [seller]);
    expect(rows).toEqual([]);
  });
});

describe('outbox', () => {
  const enqueue = (topic: string, payload: Record<string, unknown>) =>
    insertRow(c, 'outbox', { topic, payload });

  it('accepts every topic the API queues, including the welcome and listing-removed emails', async () => {
    const userId = randomUUID();
    const itemId = randomUUID();
    await enqueue('SEARCH_SYNC', { itemId });
    await enqueue('EMAIL_EXPIRY_REMINDER', { itemId });
    await enqueue('EMAIL_LISTING_HIDDEN', { itemId });
    await enqueue('EMAIL_LISTING_REMOVED', { itemId });
    await enqueue('EMAIL_WELCOME', { userId });
    await enqueue('EMAIL_ADDRESS_CODE', { verificationId: randomUUID() });
    await enqueue('ADMIN_ALERT', { kind: 'TEST', itemId, message: 'ok' });
  });

  it('rejects an unknown topic (outbox_topic_check)', async () => {
    await expectPgError(enqueue('EMAIL_NEWSLETTER', { userId: randomUUID() }), CHECK_VIOLATION, 'outbox_topic_check');
    await expectPgError(enqueue('email_welcome', { userId: randomUUID() }), CHECK_VIOLATION, 'outbox_topic_check');
  });
});

describe('notification emails', () => {
  const addVerified = (userId: string, email = 'notify@example.com') =>
    c.query(`INSERT INTO notification_emails (user_id, email) VALUES ($1, $2)`, [userId, email]);

  const addVerification = (userId: string, email = 'pending@example.com') =>
    insertRow(c, 'notification_email_verifications', {
      id: randomUUID(),
      user_id: userId,
      email,
      expires_at: inDays(1),
    });

  it('allows at most one pending verification per user', async () => {
    const user = await insertUser(c);
    await addVerification(user, 'first@example.com');
    await expectPgError(
      addVerification(user, 'second@example.com'),
      UNIQUE_VIOLATION,
      'notification_email_verifications_user_id_key',
    );
  });

  it('enforces address length between 3 and 254 characters on both tables', async () => {
    const user = await insertUser(c);
    const tooLong = `${'a'.repeat(249)}@x.com`; // 255 chars
    await expectPgError(
      addVerified(user, tooLong),
      CHECK_VIOLATION,
      'notification_emails_email_check',
    );
    await expectPgError(
      addVerified(user, 'ab'),
      CHECK_VIOLATION,
      'notification_emails_email_check',
    );
    await expectPgError(
      addVerification(user, tooLong),
      CHECK_VIOLATION,
      'notification_email_verifications_email_check',
    );
    await expectPgError(
      addVerification(user, 'ab'),
      CHECK_VIOLATION,
      'notification_email_verifications_email_check',
    );
  });

  it('clears both tables for an erased user and leaves other users alone', async () => {
    const erased = await insertUser(c);
    const other = await insertUser(c);
    await addVerified(erased, 'erased@example.com');
    await addVerification(erased, 'erased-pending@example.com');
    await addVerified(other, 'other@example.com');
    await addVerification(other, 'other-pending@example.com');

    await c.query(
      `UPDATE users SET google_id = NULL, email = NULL, display_name = NULL, public_name = NULL,
         custom_name = NULL, default_dorm_building_id = NULL, default_contact_links = NULL,
         avatar_url = NULL, status = 'DELETED', deleted_at = NOW()
       WHERE id = $1`,
      [erased],
    );

    const count = async (table: string, id: string) =>
      (await c.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE user_id = $1`, [id])).rows[0]!.n;

    expect(await count('notification_emails', erased)).toBe(0);
    expect(await count('notification_email_verifications', erased)).toBe(0);
    expect(await count('notification_emails', other)).toBe(1);
    expect(await count('notification_email_verifications', other)).toBe(1);
  });

  it('cascades both tables when the user row is deleted', async () => {
    const user = await insertUser(c);
    await addVerified(user);
    await addVerification(user);
    await c.query(`DELETE FROM users WHERE id = $1`, [user]);

    expect((await c.query(`SELECT 1 FROM notification_emails WHERE user_id = $1`, [user])).rows).toEqual([]);
    expect((await c.query(`SELECT 1 FROM notification_email_verifications WHERE user_id = $1`, [user])).rows).toEqual([]);
  });
});

describe('notifications', () => {
  const addNotification = (itemId: string, kind = 'LISTING_EXPIRED') =>
    insertRow(c, 'notifications', { item_id: itemId, kind });

  it('cascades when the listing row is deleted', async () => {
    const seller = await insertUser(c);
    const item = await insertItem(c, seller);
    await addNotification(item, 'LISTING_EXPIRED');

    await c.query(`DELETE FROM items WHERE id = $1`, [item]);

    expect((await c.query(`SELECT 1 FROM notifications WHERE item_id = $1`, [item])).rows).toEqual([]);
  });

  it('deletes all notices for an erased seller and leaves other sellers alone', async () => {
    const seller = await insertUser(c);
    const other = await insertUser(c);
    const sellerItem1 = await insertItem(c, seller);
    const sellerItem2 = await insertItem(c, seller);
    const otherItem = await insertItem(c, other);
    await addNotification(sellerItem1, 'LISTING_EXPIRED');
    await addNotification(sellerItem2, 'LISTING_HIDDEN');
    await addNotification(otherItem, 'LISTING_RESTORED');

    await c.query(
      `UPDATE users SET google_id = NULL, email = NULL, display_name = NULL, public_name = NULL,
         custom_name = NULL, default_dorm_building_id = NULL, default_contact_links = NULL,
         avatar_url = NULL, status = 'DELETED', deleted_at = NOW()
       WHERE id = $1`,
      [seller],
    );

    const countForSeller = async (sellerId: string) =>
      (
        await c.query<{ n: number }>(
          `SELECT count(*)::int AS n
           FROM notifications n
           JOIN items i ON i.id = n.item_id
           WHERE i.seller_id = $1`,
          [sellerId],
        )
      ).rows[0]!.n;

    expect(await countForSeller(seller)).toBe(0);
    expect(await countForSeller(other)).toBe(1);
  });
});
