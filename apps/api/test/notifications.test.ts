import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { insertItem, startDatabase, type TestDatabase } from '@chula-marketplace/db/testing';
import type { NotificationKind } from '@chula-marketplace/shared';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { configureApp, createFastifyAdapter } from '../src/app-factory.ts';
import { AppModule } from '../src/app.module.ts';
import { parseConfig, type Config } from '../src/common/config.ts';
import type { Limiters } from '../src/common/limiters.ts';
import { NestPinoLogger, createPinoLogger } from '../src/common/logger.ts';
import { CONFIG, LIMITERS } from '../src/common/tokens.ts';
import {
  GoogleAuthAdapter,
  type VerifiedGoogleClaims,
} from '../src/data/adapters/google-auth.adapter.ts';
import { JobsService } from '../src/services/jobs.service.ts';

const INTERNAL_TOKEN = 'notifications-test-token';

class FakeGoogleAuthAdapter {
  async verifyIdToken(idToken: string): Promise<VerifiedGoogleClaims | null> {
    return JSON.parse(idToken) as VerifiedGoogleClaims;
  }
}

function makeConfig(database: TestDatabase): Config {
  return parseConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: database.apiUrl,
    INTERNAL_API_TOKENS: INTERNAL_TOKEN,
    GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com',
    POLICY_TOS_VERSION: '2026-12',
    POLICY_PRIVACY_VERSION: '2026-12',
    S3_INTERNAL_ENDPOINT: 'http://127.0.0.1:1',
    S3_PUBLIC_UPLOAD_ENDPOINT: 'http://127.0.0.1:1',
    S3_ACCESS_KEY_ID: 'unused',
    S3_SECRET_ACCESS_KEY: 'unused',
    IMG_PUBLIC_BASE: 'http://img.localhost',
    MEILI_URL: 'http://127.0.0.1:1',
    MEILI_SEARCH_KEY: 'unused',
    MEILI_WRITE_KEY: 'unused',
    EMAIL_PROVIDER: 'noop',
    WEB_BASE_URL: 'http://localhost:3000',
    RUN_STARTUP_CHECKS: 'false',
    RUN_WORKERS: 'false',
  });
}

let database: TestDatabase;
let owner: pg.Client;
let app: NestFastifyApplication;
let ipCounter = 10;

function nextIp(): string {
  ipCounter = (ipCounter % 240) + 10;
  return `198.51.100.${ipCounter}`;
}

const headers = (extra: Record<string, string> = {}) => ({
  'x-internal-token': INTERNAL_TOKEN,
  ...extra,
});

async function signIn(
  sub: string,
  opts: { role?: 'USER' | 'ADMIN' } = {},
): Promise<{ userId: string; token: string }> {
  const ip = nextIp();
  const login = await app.inject({
    method: 'POST',
    url: '/v1/auth/google',
    headers: headers({ 'x-client-ip': ip }),
    payload: {
      idToken: JSON.stringify({
        sub,
        email: `${sub}@student.chula.ac.th`,
        email_verified: true,
        name: `ผู้ใช้ ${sub}`,
        given_name: `ชื่อ_${sub.slice(0, 6)}`,
        family_name: 'ทดสอบ',
        hd: 'student.chula.ac.th',
        nonce: `nonce-${sub}`,
      }),
      nonce: `nonce-${sub}`,
    },
  });
  expect(login.statusCode).toBe(200);
  const { sessionToken, user } = login.json();

  if (opts.role === 'ADMIN') {
    await owner.query(`UPDATE users SET role = 'ADMIN' WHERE id = $1`, [user.id]);
  }

  const ack = await app.inject({
    method: 'POST',
    url: '/v1/me/policy-acks',
    headers: headers({ authorization: `Session ${sessionToken}`, 'x-client-ip': ip }),
  });
  expect(ack.statusCode).toBe(200);
  return { userId: user.id, token: sessionToken };
}

interface StoredNotification {
  id: string;
  item_id: string;
  kind: NotificationKind;
  created_at: Date;
  read_at: Date | null;
}

async function noticesForItem(itemId: string): Promise<StoredNotification[]> {
  const { rows } = await owner.query<StoredNotification>(
    `SELECT id, item_id, kind, created_at, read_at
     FROM notifications
     WHERE item_id = $1
     ORDER BY created_at DESC, id DESC`,
    [itemId],
  );
  return rows;
}

async function noticesForSeller(sellerId: string): Promise<StoredNotification[]> {
  const { rows } = await owner.query<StoredNotification>(
    `SELECT n.id, n.item_id, n.kind, n.created_at, n.read_at
     FROM notifications n
     JOIN items i ON i.id = n.item_id
     WHERE i.seller_id = $1
     ORDER BY n.created_at DESC, n.id DESC`,
    [sellerId],
  );
  return rows;
}

async function withinTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

beforeAll(async () => {
  database = await startDatabase();
  owner = await database.connect();

  const logger = createPinoLogger('silent');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CONFIG)
    .useValue(makeConfig(database))
    .overrideProvider(GoogleAuthAdapter)
    .useValue(new FakeGoogleAuthAdapter())
    .compile();

  app = moduleRef.createNestApplication<NestFastifyApplication>(createFastifyAdapter(logger), {
    logger: new NestPinoLogger(logger),
  });
  configureApp(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

beforeEach(async () => {
  await app.get<Limiters>(LIMITERS).global.delete('all');
});

afterAll(async () => {
  await app?.close();
  await owner?.end();
  await database?.container.stop().catch(() => undefined);
});

describe('recording listing notifications', () => {
  it('writes one LISTING_EXPIRED notice when the hourly job runs twice', async () => {
    const seller = await signIn('exp-notice-seller');
    const itemId = await insertItem(owner, seller.userId, {
      expires_at: new Date(Date.now() - 12 * 3_600_000),
    });

    const jobs = app.get(JobsService);
    await jobs.runHourly();
    await jobs.runHourly();

    const notices = await noticesForItem(itemId);
    expect(notices.map((n) => n.kind)).toEqual(['LISTING_EXPIRED']);
  });

  it('writes LISTING_HIDDEN on the third eligible report and nothing on the first two', async () => {
    const seller = await signIn('rep-notice-seller');
    const r1 = await signIn('rep-notice-1');
    const r2 = await signIn('rep-notice-2');
    const r3 = await signIn('rep-notice-3');
    const itemId = await insertItem(owner, seller.userId);

    for (const [idx, rep] of [r1, r2, r3].entries()) {
      const res = await app.inject({
        method: 'POST',
        url: `/v1/items/${itemId}/reports`,
        headers: headers({ authorization: `Session ${rep.token}`, 'x-client-ip': nextIp() }),
        payload: { reason: 'SCAM' },
      });
      expect(res.statusCode).toBe(201);
      const notices = await noticesForItem(itemId);
      if (idx < 2) {
        expect(notices).toEqual([]);
      } else {
        expect(notices.map((n) => n.kind)).toEqual(['LISTING_HIDDEN']);
      }
    }
  });

  it('writes LISTING_RESTORED on restore and LISTING_REMOVED on removal and on an accepted takedown', async () => {
    const admin = await signIn('mod-notice-admin', { role: 'ADMIN' });
    const seller = await signIn('mod-notice-seller');
    const hiddenItemId = await insertItem(owner, seller.userId, { status: 'UNDER_REVIEW' });
    const removedItemId = await insertItem(owner, seller.userId);
    const takedownItemId = await insertItem(owner, seller.userId);

    const restoreRes = await app.inject({
      method: 'POST',
      url: `/v1/admin/items/${hiddenItemId}/restore`,
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(restoreRes.statusCode).toBe(200);
    expect((await noticesForItem(hiddenItemId)).map((n) => n.kind)).toEqual(['LISTING_RESTORED']);

    const removeRes = await app.inject({
      method: 'POST',
      url: `/v1/admin/items/${removedItemId}/remove`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { reason: 'SPAM' },
    });
    expect(removeRes.statusCode).toBe(200);
    expect((await noticesForItem(removedItemId)).map((n) => n.kind)).toEqual(['LISTING_REMOVED']);

    const tdCreate = await app.inject({
      method: 'POST',
      url: '/v1/admin/takedowns',
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: {
        itemId: takedownItemId,
        receivedAt: new Date().toISOString(),
        channel: 'EMAIL',
        requester: 'RIGHTS_HOLDER',
        grounds: 'IP_INFRINGEMENT',
        reference: 'REF-NOTICE-1',
      },
    });
    expect(tdCreate.statusCode).toBe(201);
    const tdDecide = await app.inject({
      method: 'POST',
      url: `/v1/admin/takedowns/${tdCreate.json().id}/decision`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { decision: 'REMOVE' },
    });
    expect(tdDecide.statusCode).toBe(200);
    expect((await noticesForItem(takedownItemId)).map((n) => n.kind)).toEqual(['LISTING_REMOVED']);
  });

  it('writes a notice even when the seller has turned both email switches off', async () => {
    const admin = await signIn('prefs-off-admin', { role: 'ADMIN' });
    const seller = await signIn('prefs-off-seller');

    const prefsRes = await app.inject({
      method: 'PATCH',
      url: '/v1/me/email-preferences',
      headers: headers({ authorization: `Session ${seller.token}` }),
      payload: { expiryReminders: false, moderationNotices: false },
    });
    expect(prefsRes.statusCode).toBe(200);

    const expiredItemId = await insertItem(owner, seller.userId, {
      expires_at: new Date(Date.now() - 12 * 3_600_000),
    });
    const removedItemId = await insertItem(owner, seller.userId);

    await app.get(JobsService).runHourly();
    const removeRes = await app.inject({
      method: 'POST',
      url: `/v1/admin/items/${removedItemId}/remove`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { reason: 'OTHER' },
    });
    expect(removeRes.statusCode).toBe(200);

    expect((await noticesForItem(expiredItemId)).map((n) => n.kind)).toEqual(['LISTING_EXPIRED']);
    expect((await noticesForItem(removedItemId)).map((n) => n.kind)).toEqual(['LISTING_REMOVED']);
  });

  it('writes nothing when the listing was already ended, or when its seller is banned', async () => {
    const admin = await signIn('noop-notice-admin', { role: 'ADMIN' });
    const seller = await signIn('noop-notice-seller');
    const bannedSeller = await signIn('noop-notice-banned');

    const soldItemId = await insertItem(owner, seller.userId, {
      status: 'SOLD',
      ended_at: new Date(),
      contact_links: null,
    });
    const liveBannedItemId = await insertItem(owner, bannedSeller.userId);

    const tdCreate = await app.inject({
      method: 'POST',
      url: '/v1/admin/takedowns',
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: {
        itemId: soldItemId,
        receivedAt: new Date().toISOString(),
        channel: 'EMAIL',
        requester: 'AUTHORITY',
        grounds: 'ILLEGAL_ITEM',
        reference: 'REF-ENDED-1',
      },
    });
    expect(tdCreate.statusCode).toBe(201);
    const tdDecide = await app.inject({
      method: 'POST',
      url: `/v1/admin/takedowns/${tdCreate.json().id}/decision`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { decision: 'REMOVE' },
    });
    expect(tdDecide.statusCode).toBe(200);
    expect(await noticesForItem(soldItemId)).toEqual([]);

    const banRes = await app.inject({
      method: 'POST',
      url: `/v1/admin/users/${bannedSeller.userId}/ban`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { reason: 'SCAM' },
    });
    expect(banRes.statusCode).toBe(200);
    expect(await noticesForItem(liveBannedItemId)).toEqual([]);
  });

  it('rolls the notice back when the change fails', async () => {
    const admin = await signIn('rollback-notice-admin', { role: 'ADMIN' });
    const seller = await signIn('rollback-notice-seller');
    const soldItemId = await insertItem(owner, seller.userId, {
      status: 'SOLD',
      ended_at: new Date(),
      contact_links: null,
    });
    const activeItemId = await insertItem(owner, seller.userId);

    const removeSold = await app.inject({
      method: 'POST',
      url: `/v1/admin/items/${soldItemId}/remove`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { reason: 'SCAM' },
    });
    expect(removeSold.statusCode).toBe(409);
    expect(removeSold.json().error.code).toBe('INVALID_STATE');
    expect(await noticesForItem(soldItemId)).toEqual([]);

    const restoreActive = await app.inject({
      method: 'POST',
      url: `/v1/admin/items/${activeItemId}/restore`,
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(restoreActive.statusCode).toBe(409);
    expect(restoreActive.json().error.code).toBe('INVALID_STATE');
    expect(await noticesForItem(activeItemId)).toEqual([]);
  });

  it('restores and removes a listing while another transaction holds the seller row FOR UPDATE', async () => {
    const admin = await signIn('lock-notice-admin', { role: 'ADMIN' });
    const seller = await signIn('lock-notice-seller');
    const hiddenItemId = await insertItem(owner, seller.userId, { status: 'UNDER_REVIEW' });
    const activeItemId = await insertItem(owner, seller.userId);

    const lockClient = await database.connect();
    try {
      await lockClient.query('BEGIN');
      await lockClient.query(`SELECT id FROM users WHERE id = $1 FOR UPDATE`, [seller.userId]);

      const restoreRes = await withinTimeout(
        app.inject({
          method: 'POST',
          url: `/v1/admin/items/${hiddenItemId}/restore`,
          headers: headers({ authorization: `Session ${admin.token}` }),
        }),
        2000,
        'restoreItem while seller row locked',
      );
      expect(restoreRes.statusCode).toBe(200);

      const removeRes = await withinTimeout(
        app.inject({
          method: 'POST',
          url: `/v1/admin/items/${activeItemId}/remove`,
          headers: headers({ authorization: `Session ${admin.token}` }),
          payload: { reason: 'SPAM' },
        }),
        2000,
        'removeItem while seller row locked',
      );
      expect(removeRes.statusCode).toBe(200);
    } finally {
      await lockClient.query('ROLLBACK').catch(() => undefined);
      await lockClient.end();
    }

    expect((await noticesForItem(hiddenItemId)).map((n) => n.kind)).toEqual(['LISTING_RESTORED']);
    expect((await noticesForItem(activeItemId)).map((n) => n.kind)).toEqual(['LISTING_REMOVED']);
  });

  it('deletes all of a seller’s notices when they delete their account', async () => {
    const seller = await signIn('erase-notice-seller');
    const other = await signIn('erase-notice-other');
    const sellerItem = await insertItem(owner, seller.userId);
    const otherItem = await insertItem(owner, other.userId);

    await owner.query(
      `INSERT INTO notifications (item_id, kind) VALUES ($1, 'LISTING_EXPIRED'), ($2, 'LISTING_HIDDEN')`,
      [sellerItem, otherItem],
    );

    const eraseRes = await app.inject({
      method: 'DELETE',
      url: '/v1/me',
      headers: headers({ authorization: `Session ${seller.token}` }),
      payload: { confirm: 'DELETE MY ACCOUNT' },
    });
    expect(eraseRes.statusCode).toBe(200);

    expect(await noticesForSeller(seller.userId)).toEqual([]);
    expect((await noticesForSeller(other.userId)).map((n) => n.kind)).toEqual(['LISTING_HIDDEN']);
  });

  it('includes notices in the data export', async () => {
    const seller = await signIn('export-notice-seller');
    const other = await signIn('export-notice-other');
    const sellerItem = await insertItem(owner, seller.userId);
    const otherItem = await insertItem(owner, other.userId);
    const olderCreated = new Date('2026-12-01T03:00:00.000Z');
    const olderRead = new Date('2026-12-02T03:00:00.000Z');
    const newerCreated = new Date('2026-12-10T03:00:00.000Z');

    await owner.query(
      `INSERT INTO notifications (id, item_id, kind, created_at, read_at)
       VALUES ($1, $2, 'LISTING_EXPIRED', $3, $4),
              ($5, $2, 'LISTING_REMOVED', $6, NULL),
              ($7, $8, 'LISTING_HIDDEN', $6, NULL)`,
      [
        randomUUID(),
        sellerItem,
        olderCreated,
        olderRead,
        randomUUID(),
        newerCreated,
        randomUUID(),
        otherItem,
      ],
    );

    const exported = await app.inject({
      method: 'GET',
      url: '/v1/me/export',
      headers: headers({ authorization: `Session ${seller.token}` }),
    });
    expect(exported.statusCode).toBe(200);
    expect(exported.json().notifications).toEqual([
      {
        kind: 'LISTING_REMOVED',
        itemId: sellerItem,
        createdAt: newerCreated.toISOString(),
        readAt: null,
      },
      {
        kind: 'LISTING_EXPIRED',
        itemId: sellerItem,
        createdAt: olderCreated.toISOString(),
        readAt: olderRead.toISOString(),
      },
    ]);
  });
});
