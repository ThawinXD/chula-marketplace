import 'reflect-metadata';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { promisify } from 'node:util';
import { HeadObjectCommand } from '@aws-sdk/client-s3';
import type { Db } from '@chula-marketplace/db';
import { startDatabase, type TestDatabase } from '@chula-marketplace/db/testing';
import { INDEX_UID } from '@chula-marketplace/search';
import { startSearch, type TestSearch } from '@chula-marketplace/search/testing';
import { BUCKETS } from '@chula-marketplace/storage';
import { startStorage, type TestStorage } from '@chula-marketplace/storage/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import type pg from 'pg';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureApp, createFastifyAdapter } from '../src/app-factory.ts';
import { AppModule } from '../src/app.module.ts';
import { parseConfig, type Config } from '../src/common/config.ts';
import type { Limiters } from '../src/common/limiters.ts';
import { createPinoLogger, NestPinoLogger } from '../src/common/logger.ts';
import { CONFIG, DB, EMAIL_SENDER, LIMITERS } from '../src/common/tokens.ts';
import type { EmailMessage, EmailSender } from '../src/data/adapters/email.adapter.ts';
import {
  GoogleAuthAdapter,
  type VerifiedGoogleClaims,
} from '../src/data/adapters/google-auth.adapter.ts';
import { StorageAdapter } from '../src/data/adapters/storage.adapter.ts';
import { createDatabase } from '../src/data/database.ts';
import { ItemsRepository } from '../src/data/repositories/items.repository.ts';
import { MaintenanceRepository } from '../src/data/repositories/maintenance.repository.ts';
import { TagsRepository } from '../src/data/repositories/tags.repository.ts';
import { AnnouncementsService } from '../src/services/announcements.service.ts';
import { JobsService } from '../src/services/jobs.service.ts';
import { OutboxService } from '../src/services/outbox.service.ts';
import { PurgeService } from '../src/services/purge.service.ts';

const execFileAsync = promisify(execFile);
const INTERNAL_TOKEN = 'admin-jobs-phase6-test-token';
const DIST_JOBS_DIR = path.resolve(import.meta.dirname, '..', 'dist', 'jobs');

class FakeGoogleAuthAdapter {
  async verifyIdToken(idToken: string): Promise<VerifiedGoogleClaims | null> {
    return JSON.parse(idToken) as VerifiedGoogleClaims;
  }
}

function makeEnv(
  database: TestDatabase,
  storage: TestStorage,
  search: TestSearch,
  extra: Partial<Record<string, string>> = {},
): Record<string, string> {
  return {
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    PORT: '8080',
    DATABASE_URL: database.apiUrl,
    DATABASE_URL_OWNER: database.url,
    INTERNAL_API_TOKENS: INTERNAL_TOKEN,
    GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com',
    CHULA_HD: 'student.chula.ac.th',
    AUTH_REQUIRE_CHULA: 'false',
    REVEAL_REQUIRE_CHULA: 'false',
    SESSION_IDLE_DAYS: '14',
    SESSION_MAX_DAYS: '30',
    MAX_ACTIVE_LISTINGS: '5',
    POLICY_TOS_VERSION: '2026-12',
    POLICY_PRIVACY_VERSION: '2026-12',
    S3_INTERNAL_ENDPOINT: storage.s3Endpoint,
    S3_PUBLIC_UPLOAD_ENDPOINT: storage.s3Endpoint,
    S3_ACCESS_KEY_ID: storage.accessKeyId,
    S3_SECRET_ACCESS_KEY: storage.secretAccessKey,
    S3_REGION: 'garage',
    IMG_PUBLIC_BASE: `http://${storage.imgHost}`,
    MEILI_URL: search.url,
    MEILI_SEARCH_KEY: search.searchKey,
    MEILI_WRITE_KEY: search.writeKey,
    MEILI_MASTER_KEY: search.masterKey,
    EMAIL_PROVIDER: 'noop',
    TAKEDOWN_RETENTION_DAYS: '365',
    WEB_BASE_URL: 'http://localhost:3000',
    RUN_STARTUP_CHECKS: 'true',
    RUN_WORKERS: 'false',
    ...extra,
  };
}

function makeConfig(
  database: TestDatabase,
  storage: TestStorage,
  search: TestSearch,
  extra: Partial<Record<string, string>> = {},
): Config {
  return parseConfig(makeEnv(database, storage, search, extra));
}

async function createApp(config: Config): Promise<NestFastifyApplication> {
  const logger = createPinoLogger('silent');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CONFIG)
    .useValue(config)
    .overrideProvider(GoogleAuthAdapter)
    .useValue(new FakeGoogleAuthAdapter())
    .compile();

  const app = moduleRef.createNestApplication<NestFastifyApplication>(
    createFastifyAdapter(logger),
    { logger: new NestPinoLogger(logger) },
  );
  configureApp(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

async function runCompiledJob(
  scriptName: string,
  envOverrides: Partial<Record<string, string>> = {},
): Promise<{ stdout: string; stderr: string }> {
  const scriptPath = path.join(DIST_JOBS_DIR, scriptName);
  const env = { ...process.env, ...makeEnv(database, storage, search, envOverrides) };
  // Ensure root .env overrides don't leak into the test child process
  delete env['API_DATABASE_URL'];
  delete env['API_PORT'];
  return execFileAsync(process.execPath, [scriptPath], { env, timeout: 30_000 });
}

async function makeJpeg(color: { r: number; g: number; b: number }): Promise<Buffer> {
  return sharp({
    create: { width: 320, height: 240, channels: 3, background: color },
  })
    .jpeg()
    .toBuffer();
}

async function waitForMeiliIdle(search: TestSearch): Promise<void> {
  const client = search.client(search.masterKey);
  for (let i = 0; i < 60; i++) {
    const tasks = await client.tasks.getTasks({ statuses: ['enqueued', 'processing'] });
    if (tasks.results.length === 0) return;
    await new Promise((r) => setTimeout(r, 50));
  }
}

/** Runs outbox batches until no row is due, so every queued SEARCH_SYNC has reached Meilisearch. */
async function drainOutbox(): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if ((await app.get(OutboxService).processBatch()) === 0) return;
  }
  throw new Error('The outbox did not drain');
}

/** Waits until some backend in the test database is blocked on a lock. */
async function waitForLockWaiter(): Promise<void> {
  for (let i = 0; i < 100; i++) {
    const res = await owner.query<{ waiting: number }>(
      `SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
       WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if (res.rows[0]!.waiting > 0) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('No backend started waiting on a lock');
}

async function s3Exists(storage: TestStorage, bucket: string, key: string): Promise<boolean> {
  const client = storage.s3();
  try {
    await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch {
    return false;
  } finally {
    client.destroy();
  }
}

let database: TestDatabase;
let storage: TestStorage;
let search: TestSearch;
let owner: pg.Client;
let app: NestFastifyApplication;
let sampleJpeg: Buffer;
let ipCounter = 10;

function nextIp(): string {
  ipCounter = (ipCounter % 240) + 10;
  return `192.0.2.${ipCounter}`;
}

const headers = (extra: Record<string, string> = {}) => ({
  'x-internal-token': INTERNAL_TOKEN,
  ...extra,
});

async function createAuthedUser(
  sub: string,
  options: { role?: 'USER' | 'ADMIN'; claims?: Partial<VerifiedGoogleClaims> } = {},
): Promise<{ userId: string; token: string }> {
  const ip = nextIp();
  const loginRes = await app.inject({
    method: 'POST',
    url: '/v1/auth/google',
    headers: headers({ 'x-client-ip': ip }),
    payload: {
      idToken: JSON.stringify({
        sub,
        email: `${sub}@student.chula.ac.th`,
        email_verified: true,
        name: `ชื่อเต็ม ${sub}`,
        given_name: `ชื่อ_${sub.slice(0, 6)}`,
        family_name: 'สมใจ',
        picture: `https://lh3.googleusercontent.com/a/${sub}`,
        hd: 'student.chula.ac.th',
        nonce: `nonce-${sub}`,
        ...options.claims,
      }),
      nonce: `nonce-${sub}`,
    },
  });
  expect(loginRes.statusCode).toBe(200);
  const { sessionToken, user } = loginRes.json();

  if (options.role === 'ADMIN') {
    await owner.query(`UPDATE users SET role = 'ADMIN' WHERE id = $1`, [user.id]);
  }

  const ackRes = await app.inject({
    method: 'POST',
    url: '/v1/me/policy-acks',
    headers: headers({ authorization: `Session ${sessionToken}`, 'x-client-ip': ip }),
  });
  expect(ackRes.statusCode).toBe(200);
  return { userId: user.id, token: sessionToken };
}

async function putRawUpload(userId: string): Promise<string> {
  const uploadId = randomUUID();
  await app.get(StorageAdapter).put(BUCKETS.uploads, `${userId}/${uploadId}`, sampleJpeg, 'image/jpeg');
  return uploadId;
}

async function publishListing(
  userId: string,
  token: string,
  overrides: Record<string, unknown> = {},
): Promise<{ id: string; images: Array<{ id: string }> }> {
  const uploadId = await putRawUpload(userId);
  const res = await app.inject({
    method: 'POST',
    url: '/v1/items',
    headers: headers({ authorization: `Session ${token}`, 'x-client-ip': nextIp() }),
    payload: {
      title: 'ตู้เย็นมินิ 1 ประตู หอใน',
      description: 'สภาพดี ใช้งานปกติ',
      priceThb: 1800,
      categoryId: 2,
      dormBuildingId: 1,
      tags: ['fridge'],
      contactLinks: { line: 'admin_test_seller' },
      uploadIds: [uploadId],
      contactVisibilityAck: true,
      ...overrides,
    },
  });
  expect(res.statusCode).toBe(201);
  return res.json();
}

beforeAll(async () => {
  [database, storage, search, sampleJpeg] = await Promise.all([
    startDatabase(),
    startStorage(),
    startSearch(),
    makeJpeg({ r: 90, g: 180, b: 120 }),
  ]);
  owner = await database.connect();
  app = await createApp(makeConfig(database, storage, search));
});

beforeEach(async () => {
  // Fast in-process inject bursts across tests can exceed the 50 req/s global bucket.
  await app.get<Limiters>(LIMITERS).global.delete('all');
});

afterAll(async () => {
  await app?.close();
  await owner?.end();
  await Promise.all([
    database?.container.stop().catch(() => undefined),
    storage?.container.stop().catch(() => undefined),
    search?.container.stop().catch(() => undefined),
  ]);
});

describe('admin RBAC and moderation workflows', () => {
  it('returns 403 FORBIDDEN to non-admin users on every /v1/admin/* route', async () => {
    const regular = await createAuthedUser('regular-non-admin');
    const fakeId = randomUUID();
    const routes: Array<{
      method: 'GET' | 'POST' | 'PATCH';
      url: string;
      payload?: Record<string, unknown>;
    }> = [
      { method: 'GET', url: '/v1/admin/reports' },
      { method: 'GET', url: '/v1/admin/items' },
      { method: 'GET', url: `/v1/admin/items/${fakeId}` },
      { method: 'POST', url: `/v1/admin/items/${fakeId}/restore` },
      { method: 'POST', url: `/v1/admin/items/${fakeId}/remove`, payload: { reason: 'SCAM' } },
      {
        method: 'POST',
        url: `/v1/admin/items/${fakeId}/legal-hold`,
        payload: { hold: true, reason: 'SCAM_EVIDENCE' },
      },
      { method: 'GET', url: '/v1/admin/users' },
      { method: 'GET', url: `/v1/admin/users/${fakeId}` },
      { method: 'POST', url: `/v1/admin/users/${fakeId}/ban`, payload: { reason: 'SCAM' } },
      {
        method: 'POST',
        url: `/v1/admin/users/${fakeId}/reset-profile`,
        payload: { reason: 'OFFENSIVE' },
      },
      { method: 'GET', url: '/v1/admin/takedowns' },
      { method: 'POST', url: '/v1/admin/takedowns', payload: {} },
      { method: 'POST', url: `/v1/admin/takedowns/${fakeId}/decision`, payload: { decision: 'REMOVE' } },
      { method: 'GET', url: '/v1/admin/announcements' },
      { method: 'POST', url: '/v1/admin/announcements', payload: {} },
      { method: 'PATCH', url: `/v1/admin/announcements/${fakeId}`, payload: {} },
      { method: 'POST', url: `/v1/admin/announcements/${fakeId}/end` },
      {
        method: 'GET',
        url: `/v1/admin/access-logs?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&purpose=REPORT_REVIEW`,
      },
    ];

    for (const route of routes) {
      const res = await app.inject({
        method: route.method,
        url: route.url,
        headers: headers({ authorization: `Session ${regular.token}` }),
        ...(route.payload !== undefined ? { payload: route.payload } : {}),
      });
      expect(res.statusCode, `${route.method} ${route.url}`).toBe(403);
      expect(res.json().error.code).toBe('FORBIDDEN');
    }
  });

  it('handles reports queue without reporter IDs, item restore/remove validation, and AdminUser PII projection', async () => {
    const admin = await createAuthedUser('mod-admin', { role: 'ADMIN' });
    const seller = await createAuthedUser('mod-seller');
    const r1 = await createAuthedUser('mod-rep-1');
    const r2 = await createAuthedUser('mod-rep-2');
    const r3 = await createAuthedUser('mod-rep-3');

    const profilePatch = await app.inject({
      method: 'PATCH',
      url: '/v1/me/profile',
      headers: headers({ authorization: `Session ${seller.token}` }),
      payload: {
        customName: 'ร้านทดสอบแอดมิน',
        defaultContactLinks: { line: 'secret_default_id' },
      },
    });
    expect(profilePatch.statusCode).toBe(200);
    const avUpload = await putRawUpload(seller.userId);
    await app.inject({
      method: 'PUT',
      url: '/v1/me/avatar',
      headers: headers({ authorization: `Session ${seller.token}` }),
      payload: { uploadId: avUpload },
    });

    const hiddenItem = await publishListing(seller.userId, seller.token, {
      title: 'สินค้าถูกซ่อนอัตโนมัติ',
    });
    const flaggedItem = await publishListing(seller.userId, seller.token, {
      title: 'สินค้าถูกรายงาน 1 ครั้ง',
    });

    // 3 reports on hiddenItem -> auto-hidden; 1 report on flaggedItem -> stays LIVE
    for (const rep of [r1, r2, r3]) {
      const res = await app.inject({
        method: 'POST',
        url: `/v1/items/${hiddenItem.id}/reports`,
        headers: headers({ authorization: `Session ${rep.token}` }),
        payload: { reason: 'SCAM', details: 'พบพฤติกรรมหลอกลวง' },
      });
      expect(res.statusCode).toBe(201);
    }
    await app.inject({
      method: 'POST',
      url: `/v1/items/${flaggedItem.id}/reports`,
      headers: headers({ authorization: `Session ${r1.token}` }),
      payload: { reason: 'SPAM' },
    });

    // OPEN reports queue puts UNDER_REVIEW first and never leaks reporter_id or email
    const openQueue = await app.inject({
      method: 'GET',
      url: '/v1/admin/reports?status=OPEN',
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(openQueue.statusCode).toBe(200);
    const openGroups = openQueue.json().open;
    expect(openGroups[0].itemId).toBe(hiddenItem.id);
    expect(openGroups[0].status).toBe('UNDER_REVIEW');
    expect(openGroups[0].suggestedReason).toBe('SCAM');
    const queueJson = JSON.stringify(openGroups);
    expect(queueJson).not.toContain(r1.userId);
    expect(queueJson).not.toContain('mod-rep-1@student.chula.ac.th');
    expect(openGroups[0].reports[0]).toMatchObject({
      reason: 'SCAM',
      reporterVerified: true,
    });

    // Admin restore brings UNDER_REVIEW back to ACTIVE and dismisses open reports
    const restored = await app.inject({
      method: 'POST',
      url: `/v1/admin/items/${hiddenItem.id}/restore`,
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(restored.statusCode).toBe(200);
    const secondRestore = await app.inject({
      method: 'POST',
      url: `/v1/admin/items/${hiddenItem.id}/restore`,
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(secondRestore.statusCode).toBe(409);
    expect(secondRestore.json().error.code).toBe('INVALID_STATE');

    // Admin remove without reason -> 400 VALIDATION_FAILED
    const badRemove = await app.inject({
      method: 'POST',
      url: `/v1/admin/items/${flaggedItem.id}/remove`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: {},
    });
    expect(badRemove.statusCode).toBe(400);
    expect(badRemove.json().error.code).toBe('VALIDATION_FAILED');

    // Admin remove with reason -> REMOVED_BY_ADMIN, upholds open reports, purges images
    const imgKey = `items/${flaggedItem.id}/${flaggedItem.images[0]!.id}-full.webp`;
    const removed = await app.inject({
      method: 'POST',
      url: `/v1/admin/items/${flaggedItem.id}/remove`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { reason: 'SPAM' },
    });
    expect(removed.statusCode).toBe(200);
    expect(await s3Exists(storage, BUCKETS.images, imgKey)).toBe(false);

    // DECIDED reports show both DISMISSED and UPHELD outcomes
    const decided = await app.inject({
      method: 'GET',
      url: '/v1/admin/reports?status=DECIDED',
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(decided.statusCode).toBe(200);
    const decidedList = decided.json().decided as Array<{ itemId: string; status: string }>;
    expect(decidedList.some((r) => r.itemId === hiddenItem.id && r.status === 'DISMISSED')).toBe(true);
    expect(decidedList.some((r) => r.itemId === flaggedItem.id && r.status === 'UPHELD')).toBe(true);

    // Admin items search by title & exact ID + detail in any phase
    const byUuid = await app.inject({
      method: 'GET',
      url: `/v1/admin/items?q=${flaggedItem.id}`,
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(byUuid.statusCode).toBe(200);
    expect(byUuid.json().items.map((i: { id: string }) => i.id)).toEqual([flaggedItem.id]);

    const itemDetail = await app.inject({
      method: 'GET',
      url: `/v1/admin/items/${flaggedItem.id}`,
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(itemDetail.statusCode).toBe(200);
    expect(itemDetail.json().removalReason).toBe('SPAM');
    expect(itemDetail.json().contactLinks).toBeNull();

    // Admin users list & detail strictly match AdminUser (no email, display_name, Google avatar, or default contacts)
    const usersList = await app.inject({
      method: 'GET',
      url: `/v1/admin/users?q=${seller.userId}`,
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(usersList.statusCode).toBe(200);
    const listStr = JSON.stringify(usersList.json());
    expect(listStr).not.toContain('mod-seller@student.chula.ac.th');
    expect(listStr).not.toContain('ชื่อเต็ม mod-seller');
    expect(listStr).not.toContain('googleusercontent.com');
    expect(listStr).not.toContain('secret_default_id');

    const userDetail = await app.inject({
      method: 'GET',
      url: `/v1/admin/users/${seller.userId}`,
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(userDetail.statusCode).toBe(200);
    expect(userDetail.json().user.name).toBe('ร้านทดสอบแอดมิน');
    expect(userDetail.json().user.role).toBe('USER');
    expect(userDetail.json().user.listingsRemovedByAdmin).toBe(1);
    expect(userDetail.json().user.upheldReports).toBe(1);
    const detailStr = JSON.stringify(userDetail.json().user);
    expect(detailStr).not.toContain('email');
    expect(detailStr).not.toContain('displayName');
    expect(detailStr).not.toContain('defaultContactLinks');
    expect(detailStr).not.toContain('googleusercontent.com');

    const adminDetail = await app.inject({
      method: 'GET',
      url: `/v1/admin/users/${admin.userId}`,
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(adminDetail.statusCode).toBe(200);
    expect(adminDetail.json().user.role).toBe('ADMIN');

    // Profile reset clears custom_name and purges uploaded avatar
    const resetRes = await app.inject({
      method: 'POST',
      url: `/v1/admin/users/${seller.userId}/reset-profile`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { reason: 'CONTACT_DETAILS' },
    });
    expect(resetRes.statusCode).toBe(200);
    expect(resetRes.json().liveItemIds).toContain(hiddenItem.id);

    const afterReset = await app.inject({
      method: 'GET',
      url: `/v1/admin/users/${seller.userId}`,
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(afterReset.json().user.name).toBe(afterReset.json().user.googleShortName);
    expect(afterReset.json().user.avatarUrl).toBeNull();
  });

  it('bans seller with legalHold=true holding all 3 listings, then releases hold clearing contacts & purging images', async () => {
    const admin = await createAuthedUser('ban-admin', { role: 'ADMIN' });
    const badSeller = await createAuthedUser('ban-target-seller');

    const live1 = await publishListing(badSeller.userId, badSeller.token, { title: 'Ban Live 1' });
    const live2 = await publishListing(badSeller.userId, badSeller.token, { title: 'Ban Live 2' });
    const ended = await publishListing(badSeller.userId, badSeller.token, { title: 'Ban Ended 3' });

    // End #3 first, then place a hold before ending? No: end #3 as SOLD -> ended item has no contacts/images,
    // while live1 & live2 retain their contacts & images when held during ban.
    await app.inject({
      method: 'POST',
      url: `/v1/items/${ended.id}/end`,
      headers: headers({ authorization: `Session ${badSeller.token}` }),
      payload: { outcome: 'SOLD' },
    });

    const banRes = await app.inject({
      method: 'POST',
      url: `/v1/admin/users/${badSeller.userId}/ban`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { reason: 'SCAM', legalHold: true },
    });
    expect(banRes.statusCode).toBe(200);
    expect(banRes.json().removedItemIds.sort()).toEqual([live1.id, live2.id].sort());

    // Banned user's session is revoked
    const meAfterBan = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: headers({ authorization: `Session ${badSeller.token}` }),
    });
    expect(meAfterBan.statusCode).toBe(401);

    // All 3 listings held with BAN_REVIEW; the 2 live ones are REMOVED_BY_ADMIN with SELLER_BANNED; no image PENDING
    const rows = await owner.query<{
      id: string;
      status: string;
      removal_reason: string | null;
      legal_hold: boolean;
      legal_hold_reason: string | null;
      contact_links: unknown;
    }>(
      `SELECT id, status, removal_reason, legal_hold, legal_hold_reason, contact_links
       FROM items WHERE seller_id = $1`,
      [badSeller.userId],
    );
    const byId = new Map(rows.rows.map((r) => [r.id, r]));
    for (const id of [live1.id, live2.id, ended.id]) {
      expect(byId.get(id)).toMatchObject({ legal_hold: true, legal_hold_reason: 'BAN_REVIEW' });
    }
    expect(byId.get(live1.id)).toMatchObject({
      status: 'REMOVED_BY_ADMIN',
      removal_reason: 'SELLER_BANNED',
    });
    expect(byId.get(live2.id)).toMatchObject({
      status: 'REMOVED_BY_ADMIN',
      removal_reason: 'SELLER_BANNED',
    });
    expect(byId.get(live1.id)!.contact_links).not.toBeNull();

    const pendingImgs = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM item_images WHERE item_id = ANY($1::uuid[]) AND purge_status = 'PENDING'`,
      [[live1.id, live2.id]],
    );
    expect(pendingImgs.rows[0]!.count).toBe(0);

    // Releasing the hold on removed live1 clears contact_links and purges its image from Garage
    const live1Key = `items/${live1.id}/${live1.images[0]!.id}-full.webp`;
    expect(await s3Exists(storage, BUCKETS.images, live1Key)).toBe(true);

    const releaseRes = await app.inject({
      method: 'POST',
      url: `/v1/admin/items/${live1.id}/legal-hold`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { hold: false, reason: 'CASE_CLOSED' },
    });
    expect(releaseRes.statusCode).toBe(200);
    expect(await s3Exists(storage, BUCKETS.images, live1Key)).toBe(false);

    const live1After = await owner.query<{ legal_hold: boolean; contact_links: unknown }>(
      `SELECT legal_hold, contact_links FROM items WHERE id = $1`,
      [live1.id],
    );
    expect(live1After.rows[0]).toEqual({ legal_hold: false, contact_links: null });
  });

  it('preserves dropped images of a live legal-held listing without polluting health metrics, then purges on release', async () => {
    const admin = await createAuthedUser('live-hold-edit-admin', { role: 'ADMIN' });
    const seller = await createAuthedUser('live-hold-edit-seller');
    const item = await publishListing(seller.userId, seller.token, { title: 'Live Held Edit Item' });
    const originalImgId = item.images[0]!.id;
    const originalFullKey = `items/${item.id}/${originalImgId}-full.webp`;

    const holdRes = await app.inject({
      method: 'POST',
      url: `/v1/admin/items/${item.id}/legal-hold`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { hold: true, reason: 'SCAM_EVIDENCE' },
    });
    expect(holdRes.statusCode).toBe(200);

    // Seller replaces the image on the live held listing
    const replacementUpload = await putRawUpload(seller.userId);
    const editRes = await app.inject({
      method: 'PATCH',
      url: `/v1/items/${item.id}`,
      headers: headers({ authorization: `Session ${seller.token}` }),
      payload: { images: [{ uploadId: replacementUpload }] },
    });
    expect(editRes.statusCode).toBe(200);

    // Original image is PENDING in DB, still preserved in Garage, and even at >=10 attempts does not trigger health/nightly alerts
    await owner.query(`UPDATE item_images SET purge_attempts = 12 WHERE id = $1`, [originalImgId]);
    await app.get(PurgeService).processBatch();
    expect(await s3Exists(storage, BUCKETS.images, originalFullKey)).toBe(true);

    const healthRes = await app.inject({
      method: 'GET',
      url: '/v1/health',
      headers: headers(),
    });
    expect(healthRes.statusCode).toBe(200);
    expect(healthRes.json()).toMatchObject({ pendingPurges: 0, stuckPurges: 0 });
    expect(await app.get(MaintenanceRepository).getStuckHealthMetrics(app.get(DB))).toMatchObject({
      stuckImages: 0,
    });

    // Releasing the hold on the live item immediately purges the previously dropped PENDING image
    const releaseRes = await app.inject({
      method: 'POST',
      url: `/v1/admin/items/${item.id}/legal-hold`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { hold: false, reason: 'CASE_CLOSED' },
    });
    expect(releaseRes.statusCode).toBe(200);
    expect(await s3Exists(storage, BUCKETS.images, originalFullKey)).toBe(false);

    const imgAfter = await owner.query<{ purge_status: string }>(
      `SELECT purge_status FROM item_images WHERE id = $1`,
      [originalImgId],
    );
    expect(imgAfter.rows[0]!.purge_status).toBe('PURGED');
  });

  it('upholds open reports on removed listings when banning a seller so none remain stuck in OPEN queue', async () => {
    const admin = await createAuthedUser('ban-report-admin', { role: 'ADMIN' });
    const seller = await createAuthedUser('ban-report-seller');
    const reporter = await createAuthedUser('ban-report-reporter');
    const item = await publishListing(seller.userId, seller.token, { title: 'Banned Seller Reported Item' });

    const repRes = await app.inject({
      method: 'POST',
      url: `/v1/items/${item.id}/reports`,
      headers: headers({ authorization: `Session ${reporter.token}` }),
      payload: { reason: 'SCAM' },
    });
    expect(repRes.statusCode).toBe(201);

    const banRes = await app.inject({
      method: 'POST',
      url: `/v1/admin/users/${seller.userId}/ban`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { reason: 'SCAM' },
    });
    expect(banRes.statusCode).toBe(200);

    const openQueue = await app.inject({
      method: 'GET',
      url: '/v1/admin/reports?status=OPEN',
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(openQueue.statusCode).toBe(200);
    expect(openQueue.json().open.some((g: { itemId: string }) => g.itemId === item.id)).toBe(false);

    const reportStatus = await owner.query<{ status: string; resolved_by: string | null }>(
      `SELECT status, resolved_by FROM reports WHERE item_id = $1`,
      [item.id],
    );
    expect(reportStatus.rows[0]).toEqual({ status: 'UPHELD', resolved_by: admin.userId });
  });

  it('queues EMAIL_LISTING_REMOVED for admin and takedown removals but not for a ban, and sends it with the reason', async () => {
    const admin = await createAuthedUser('rm-mail-admin', { role: 'ADMIN' });
    const seller = await createAuthedUser('rm-mail-seller');
    const bannedSeller = await createAuthedUser('rm-mail-banned');
    const byAdmin = await publishListing(seller.userId, seller.token, { title: 'ประกาศที่ผู้ดูแลลบ', priceThb: 120 });
    const byTakedown = await publishListing(seller.userId, seller.token, { title: 'ประกาศที่ถูกแจ้งลบ' });
    const byBan = await publishListing(bannedSeller.userId, bannedSeller.token, { title: 'ประกาศของบัญชีที่ถูกแบน' });

    const removed = await app.inject({
      method: 'POST',
      url: `/v1/admin/items/${byAdmin.id}/remove`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { reason: 'PROHIBITED_ITEM' },
    });
    expect(removed.statusCode).toBe(200);

    const takedown = await app.inject({
      method: 'POST',
      url: '/v1/admin/takedowns',
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: {
        itemId: byTakedown.id,
        receivedAt: new Date().toISOString(),
        channel: 'EMAIL',
        requester: 'RIGHTS_HOLDER',
        grounds: 'IP_INFRINGEMENT',
        reference: 'REF-RM-MAIL',
      },
    });
    expect(takedown.statusCode).toBe(201);
    const decision = await app.inject({
      method: 'POST',
      url: `/v1/admin/takedowns/${takedown.json().id}/decision`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { decision: 'REMOVE' },
    });
    expect(decision.statusCode).toBe(200);

    const ban = await app.inject({
      method: 'POST',
      url: `/v1/admin/users/${bannedSeller.userId}/ban`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { reason: 'SCAM' },
    });
    expect(ban.statusCode).toBe(200);

    const queued = await owner.query<{ payload: { itemId: string } }>(
      `SELECT payload FROM outbox WHERE topic = 'EMAIL_LISTING_REMOVED' AND payload->>'itemId' = ANY($1::text[])
       ORDER BY id`,
      [[byAdmin.id, byTakedown.id, byBan.id]],
    );
    expect(queued.rows.map((r) => r.payload)).toEqual([{ itemId: byAdmin.id }, { itemId: byTakedown.id }]);

    const sender = app.get<EmailSender>(EMAIL_SENDER);
    const send = vi.spyOn(sender, 'send');
    try {
      await drainOutbox();
      const removalEmails = send.mock.calls
        .map(([message]) => message)
        .filter((m): m is Extract<EmailMessage, { kind: 'LISTING_REMOVED' }> => m.kind === 'LISTING_REMOVED')
        .filter((m) => [byAdmin.id, byTakedown.id, byBan.id].includes(m.itemId));
      expect(removalEmails).toEqual([
        expect.objectContaining({
          to: 'rm-mail-seller@student.chula.ac.th',
          itemId: byAdmin.id,
          title: 'ประกาศที่ผู้ดูแลลบ',
          priceThb: 120,
          removalReason: 'PROHIBITED_ITEM',
        }),
        expect.objectContaining({
          to: 'rm-mail-seller@student.chula.ac.th',
          itemId: byTakedown.id,
          removalReason: 'LEGAL_TAKEDOWN',
        }),
      ]);
    } finally {
      send.mockRestore();
    }
  });

  it('blocks banning another ADMIN account while preserving self-ban rejection', async () => {
    const admin1 = await createAuthedUser('ban-peer-admin-1', { role: 'ADMIN' });
    const admin2 = await createAuthedUser('ban-peer-admin-2', { role: 'ADMIN' });

    const peerBan = await app.inject({
      method: 'POST',
      url: `/v1/admin/users/${admin2.userId}/ban`,
      headers: headers({ authorization: `Session ${admin1.token}` }),
      payload: { reason: 'SCAM' },
    });
    expect(peerBan.statusCode).toBe(403);
    expect(peerBan.json().error.code).toBe('FORBIDDEN');

    const selfBan = await app.inject({
      method: 'POST',
      url: `/v1/admin/users/${admin1.userId}/ban`,
      headers: headers({ authorization: `Session ${admin1.token}` }),
      payload: { reason: 'SCAM' },
    });
    expect(selfBan.statusCode).toBe(409);
    expect(selfBan.json().error.code).toBe('INVALID_STATE');

    const stillActive = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: headers({ authorization: `Session ${admin2.token}` }),
    });
    expect(stillActive.statusCode).toBe(200);
  });
});

describe('takedown register, announcements, and audited access logs', () => {
  it('enforces takedown reference PII rules, snapshots item title, decides once, and removes with LEGAL_TAKEDOWN', async () => {
    const admin = await createAuthedUser('td-admin', { role: 'ADMIN' });
    const seller = await createAuthedUser('td-seller');
    const item1 = await publishListing(seller.userId, seller.token, { title: 'สินค้าโดนแจ้งลิขสิทธิ์' });
    const item2 = await publishListing(seller.userId, seller.token, { title: 'สินค้าไม่ผิดกฎหมาย' });

    // Rejects email or Thai phone in reference
    for (const badRef of ['notice@lawyer.th', 'โทร 081-234-5678 เรื่องลิขสิทธิ์']) {
      const bad = await app.inject({
        method: 'POST',
        url: '/v1/admin/takedowns',
        headers: headers({ authorization: `Session ${admin.token}` }),
        payload: {
          itemId: item1.id,
          receivedAt: new Date().toISOString(),
          channel: 'EMAIL',
          requester: 'RIGHTS_HOLDER',
          grounds: 'IP_INFRINGEMENT',
          reference: badRef,
        },
      });
      expect(bad.statusCode).toBe(400);
      expect(bad.json().error.code).toBe('VALIDATION_FAILED');
    }

    const created1 = await app.inject({
      method: 'POST',
      url: '/v1/admin/takedowns',
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: {
        itemId: item1.id,
        receivedAt: new Date().toISOString(),
        channel: 'OFFICIAL_ORDER',
        requester: 'AUTHORITY',
        grounds: 'ILLEGAL_ITEM',
        reference: 'ORDER-2026-0099',
      },
    });
    expect(created1.statusCode).toBe(201);
    const td1 = created1.json();
    expect(td1.code).toMatch(/^TD-\d{4,}$/);
    expect(td1.itemTitle).toBe('สินค้าโดนแจ้งลิขสิทธิ์');
    expect(td1.status).toBe('PENDING');

    // Decide REMOVE -> listing becomes REMOVED_BY_ADMIN + LEGAL_TAKEDOWN; deciding twice -> 409 INVALID_STATE
    const removeDecision = await app.inject({
      method: 'POST',
      url: `/v1/admin/takedowns/${td1.id}/decision`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { decision: 'REMOVE' },
    });
    expect(removeDecision.statusCode).toBe(200);
    expect(removeDecision.json().status).toBe('REMOVED');

    const twice = await app.inject({
      method: 'POST',
      url: `/v1/admin/takedowns/${td1.id}/decision`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { decision: 'REJECT', rejectReason: 'OTHER' },
    });
    expect(twice.statusCode).toBe(409);
    expect(twice.json().error.code).toBe('INVALID_STATE');

    const item1Row = await owner.query<{ status: string; removal_reason: string | null }>(
      `SELECT status, removal_reason FROM items WHERE id = $1`,
      [item1.id],
    );
    expect(item1Row.rows[0]).toEqual({
      status: 'REMOVED_BY_ADMIN',
      removal_reason: 'LEGAL_TAKEDOWN',
    });

    // Record & REJECT second takedown -> item2 stays ACTIVE
    const created2 = await app.inject({
      method: 'POST',
      url: '/v1/admin/takedowns',
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: {
        itemId: item2.id,
        receivedAt: new Date().toISOString(),
        channel: 'EMAIL',
        requester: 'INDIVIDUAL',
        grounds: 'DEFAMATION',
        reference: 'CASE-2026-0100',
      },
    });
    const td2 = created2.json();
    const rejectRes = await app.inject({
      method: 'POST',
      url: `/v1/admin/takedowns/${td2.id}/decision`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { decision: 'REJECT', rejectReason: 'NOT_UNLAWFUL' },
    });
    expect(rejectRes.statusCode).toBe(200);
    expect(rejectRes.json()).toMatchObject({ status: 'REJECTED', rejectReason: 'NOT_UNLAWFUL' });

    const decidedList = await app.inject({
      method: 'GET',
      url: '/v1/admin/takedowns?status=DECIDED',
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(decidedList.json().takedowns.map((t: { id: string }) => t.id)).toContain(td1.id);
    expect(decidedList.json().takedowns.map((t: { id: string }) => t.id)).toContain(td2.id);
  });

  it('enforces announcement validation, non-overlap (incl. concurrent creates), phase transitions, and zero message text in logs', async () => {
    const admin = await createAuthedUser('ann-admin', { role: 'ADMIN' });
    const now = Date.now();
    const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();

    // Rejects invalid message (>120 code points, newline), bad link (javascript:, //host), >30d window
    const invalidPayloads = [
      { message: 'ก'.repeat(121), linkUrl: null, tone: 'INFO', dismissible: true, startsAt: iso(60_000), endsAt: iso(3_600_000) },
      { message: 'บรรทัด 1\nบรรทัด 2', linkUrl: null, tone: 'INFO', dismissible: true, startsAt: iso(60_000), endsAt: iso(3_600_000) },
      { message: 'bad js link', linkUrl: 'javascript:alert(1)', tone: 'INFO', dismissible: true, startsAt: iso(60_000), endsAt: iso(3_600_000) },
      { message: 'bad proto-rel', linkUrl: '//evil.example/x', tone: 'INFO', dismissible: true, startsAt: iso(60_000), endsAt: iso(3_600_000) },
      { message: 'too long window', linkUrl: null, tone: 'INFO', dismissible: true, startsAt: iso(60_000), endsAt: iso(31 * 86_400_000) },
    ];
    for (const payload of invalidPayloads) {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/admin/announcements',
        headers: headers({ authorization: `Session ${admin.token}` }),
        payload,
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_FAILED');
    }

    // Create scheduled announcement -> public /current returns null, PATCH works, cancelling frees its window
    const scheduledRes = await app.inject({
      method: 'POST',
      url: '/v1/admin/announcements',
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: {
        message: 'ประกาศทดสอบล่วงหน้า ห้ามหลุดลง log',
        linkUrl: '/help/safety',
        tone: 'INFO',
        dismissible: true,
        startsAt: iso(3_600_000),
        endsAt: iso(7_200_000),
      },
    });
    expect(scheduledRes.statusCode).toBe(201);
    const scheduled = scheduledRes.json();
    expect(scheduled.phase).toBe('SCHEDULED');

    const beforeStart = await app.inject({ method: 'GET', url: '/v1/announcements/current', headers: headers() });
    expect(beforeStart.json()).toBeNull();

    // Overlapping create returns 409 ANNOUNCEMENT_OVERLAP with conflictingId
    const overlap = await app.inject({
      method: 'POST',
      url: '/v1/admin/announcements',
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: {
        message: 'ทับช่วงเวลา',
        linkUrl: null,
        tone: 'WARNING',
        dismissible: false,
        startsAt: iso(4_000_000),
        endsAt: iso(8_000_000),
      },
    });
    expect(overlap.statusCode).toBe(409);
    expect(overlap.json().error.code).toBe('ANNOUNCEMENT_OVERLAP');
    expect(overlap.json().error.details.conflictingId).toBe(scheduled.id);

    // PATCH scheduled succeeds
    const patched = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/announcements/${scheduled.id}`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { message: 'อัปเดตข้อความก่อนเริ่ม' },
    });
    expect(patched.statusCode).toBe(200);

    // Cancel scheduled -> frees its window
    const cancelled = await app.inject({
      method: 'POST',
      url: `/v1/admin/announcements/${scheduled.id}/end`,
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(cancelled.statusCode).toBe(200);
    expect(cancelled.json().phase).toBe('CANCELLED');

    // Two concurrent overlapping creates in the freed window -> exactly 1 succeeds, 1 gets ANNOUNCEMENT_OVERLAP
    const annService = app.get(AnnouncementsService);
    const race = await Promise.allSettled(
      [1, 2].map((i) =>
        annService.create(
          {
            requestId: `ann-race-${i}`,
            actor: {
              userId: admin.userId,
              role: 'ADMIN',
              sessionId: randomUUID(),
              sessionCreatedAt: new Date(),
              isChulaVerified: true,
              userCreatedAt: new Date(),
            },
            client: { ip: nextIp(), ua: 'Vitest', country: 'TH' },
          },
          {
            message: `ประกาศพร้อมกัน #${i}`,
            linkUrl: null,
            tone: 'INFO',
            dismissible: true,
            startsAt: iso(4_000_000),
            endsAt: iso(6_000_000),
          },
        ),
      ),
    );
    expect(race.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(race.filter((r) => r.status === 'rejected')).toHaveLength(1);

    // Live announcement appears on /v1/announcements/current, rejects PATCH with 409, disappears after stop
    const liveRes = await app.inject({
      method: 'POST',
      url: '/v1/admin/announcements',
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: {
        message: 'ประกาศสดตอนนี้ SECRET_MSG_CHECK',
        linkUrl: 'https://www.chula.ac.th/',
        tone: 'WARNING',
        dismissible: false,
        startsAt: iso(-5_000),
        endsAt: iso(1_800_000),
      },
    });
    expect(liveRes.statusCode).toBe(201);
    const liveAnn = liveRes.json();
    expect(liveAnn.phase).toBe('LIVE');

    const currentLive = await app.inject({ method: 'GET', url: '/v1/announcements/current', headers: headers() });
    expect(currentLive.json().id).toBe(liveAnn.id);

    const patchLive = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/announcements/${liveAnn.id}`,
      headers: headers({ authorization: `Session ${admin.token}` }),
      payload: { message: 'แก้ไม่ได้' },
    });
    expect(patchLive.statusCode).toBe(409);
    expect(patchLive.json().error.code).toBe('INVALID_STATE');

    const stopped = await app.inject({
      method: 'POST',
      url: `/v1/admin/announcements/${liveAnn.id}/end`,
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(stopped.statusCode).toBe(200);

    const afterStop = await app.inject({ method: 'GET', url: '/v1/announcements/current', headers: headers() });
    expect(afterStop.json()).toBeNull();

    // No ANNOUNCEMENT_* log row contains any message text
    const annLogs = await owner.query<{ metadata: unknown }>(
      `SELECT metadata FROM access_logs WHERE event_type LIKE 'ANNOUNCEMENT_%'`,
    );
    expect(annLogs.rows.length).toBeGreaterThanOrEqual(4);
    const serialized = JSON.stringify(annLogs.rows);
    expect(serialized).not.toContain('SECRET_MSG_CHECK');
    expect(serialized).not.toContain('ประกาศทดสอบล่วงหน้า');
  });

  it('requires purpose and <= 31 day range on GET /v1/admin/access-logs and writes exactly one ADMIN_LOG_ACCESSED row', async () => {
    const admin = await createAuthedUser('logs-admin', { role: 'ADMIN' });
    const now = new Date();
    const from1d = new Date(now.getTime() - 86_400_000).toISOString();
    const from40d = new Date(now.getTime() - 40 * 86_400_000).toISOString();
    const toNow = new Date(now.getTime() + 60_000).toISOString();

    const missingPurpose = await app.inject({
      method: 'GET',
      url: `/v1/admin/access-logs?from=${encodeURIComponent(from1d)}&to=${encodeURIComponent(toNow)}`,
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(missingPurpose.statusCode).toBe(400);

    const tooWide = await app.inject({
      method: 'GET',
      url: `/v1/admin/access-logs?from=${encodeURIComponent(from40d)}&to=${encodeURIComponent(toNow)}&purpose=REPORT_REVIEW`,
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(tooWide.statusCode).toBe(400);

    const valid = await app.inject({
      method: 'GET',
      url: `/v1/admin/access-logs?from=${encodeURIComponent(from1d)}&to=${encodeURIComponent(toNow)}&purpose=SECURITY_INCIDENT&limit=10`,
      headers: headers({ authorization: `Session ${admin.token}` }),
    });
    expect(valid.statusCode).toBe(200);
    expect(Array.isArray(valid.json().logs)).toBe(true);

    const audit = await owner.query<{ metadata: Record<string, unknown> }>(
      `SELECT metadata FROM access_logs WHERE actor_id = $1 AND event_type = 'ADMIN_LOG_ACCESSED'`,
      [admin.userId],
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0]!.metadata['purpose']).toBe('SECURITY_INCIDENT');
  });
});

describe('standalone compiled CLI jobs (hourly, nightly, reindex, reapply-erasures)', () => {
  it('runs compiled dist/jobs/hourly.js for expiry reminders and grace-window purges', async () => {
    const seller = await createAuthedUser('hourly-job-seller');
    const graceItem = await publishListing(seller.userId, seller.token, { title: 'Hourly Reminder Item' });
    const overdueItem = await publishListing(seller.userId, seller.token, { title: 'Hourly Purge Item' });
    const heldOverdue = await publishListing(seller.userId, seller.token, { title: 'Hourly Held Item' });

    await owner.query(`UPDATE items SET expires_at = NOW() - INTERVAL '12 hours' WHERE id = $1`, [
      graceItem.id,
    ]);
    await owner.query(`UPDATE items SET expires_at = NOW() - INTERVAL '80 hours' WHERE id = $1`, [
      overdueItem.id,
    ]);
    await owner.query(
      `UPDATE items
       SET expires_at = NOW() - INTERVAL '80 hours',
           legal_hold = TRUE,
           legal_hold_reason = 'POLICE_REPORT',
           legal_hold_since = NOW()
       WHERE id = $1`,
      [heldOverdue.id],
    );

    await runCompiledJob('hourly.js');

    const check = await owner.query<{
      id: string;
      status: string;
      reminder_sent_at: Date | null;
      contact_links: unknown;
    }>(`SELECT id, status, reminder_sent_at, contact_links FROM items WHERE id = ANY($1::uuid[])`, [
      [graceItem.id, overdueItem.id, heldOverdue.id],
    ]);
    const byId = new Map(check.rows.map((r) => [r.id, r]));
    expect(byId.get(graceItem.id)!.reminder_sent_at).toBeInstanceOf(Date);
    expect(byId.get(overdueItem.id)).toMatchObject({ status: 'PURGED', contact_links: null });
    expect(byId.get(heldOverdue.id)!.status).toBe('ACTIVE');

    const reminderOutbox = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM outbox WHERE topic = 'EMAIL_EXPIRY_REMINDER' AND payload->>'itemId' = $1`,
      [graceItem.id],
    );
    expect(reminderOutbox.rows[0]!.count).toBe(1);

    // Purge loop deletes overdueItem's images
    await app.get(PurgeService).processBatch();
    const overdueKey = `items/${overdueItem.id}/${overdueItem.images[0]!.id}-full.webp`;
    expect(await s3Exists(storage, BUCKETS.images, overdueKey)).toBe(false);
  });

  it('runs compiled dist/jobs/nightly.js as app_owner across all 14 maintenance steps', async () => {
    const seller = await createAuthedUser('nightly-job-seller');
    const admin = await createAuthedUser('nightly-job-admin', { role: 'ADMIN' });

    // Seed old records across tables that nightly should clean, plus protected records it must keep
    const oldEndedId = randomUUID();
    const oldHeldId = randomUUID();
    await owner.query(
      `INSERT INTO items (id, seller_id, category_id, title, price_thb, status, expires_at, ended_at)
       VALUES ($1, $2, 1, 'Old Ended', 100, 'SOLD', NOW() - INTERVAL '110 days', NOW() - INTERVAL '95 days')`,
      [oldEndedId, seller.userId],
    );
    await owner.query(
      `INSERT INTO items (id, seller_id, category_id, title, price_thb, status, expires_at, ended_at, legal_hold, legal_hold_reason, legal_hold_since)
       VALUES ($1, $2, 1, 'Old Held', 100, 'SOLD', NOW() - INTERVAL '110 days', NOW() - INTERVAL '95 days', TRUE, 'OFFICIAL_REQUEST', NOW())`,
      [oldHeldId, seller.userId],
    );

    const oldDeletedUser = randomUUID();
    await owner.query(
      `INSERT INTO users (id, status, deleted_at) VALUES ($1, 'DELETED', NOW() - INTERVAL '95 days')`,
      [oldDeletedUser],
    );
    await owner.query(
      `INSERT INTO erasures (user_id, erased_at) VALUES ($1, NOW() - INTERVAL '95 days')`,
      [oldDeletedUser],
    );

    // Old DELETED user who still owns a legal-held listing must NOT be deleted (nor cascade-delete held evidence)
    const oldHeldDeletedUser = randomUUID();
    const heldDeletedUserItemId = randomUUID();
    const heldDeletedUserImageId = randomUUID();
    const heldImageKey = `items/${heldDeletedUserItemId}/${heldDeletedUserImageId}-full.webp`;
    const heldThumbKey = `items/${heldDeletedUserItemId}/${heldDeletedUserImageId}-thumb.webp`;
    await owner.query(
      `INSERT INTO users (id, status, deleted_at) VALUES ($1, 'DELETED', NOW() - INTERVAL '120 days')`,
      [oldHeldDeletedUser],
    );
    await owner.query(
      `INSERT INTO items (id, seller_id, category_id, title, price_thb, status, expires_at, ended_at, legal_hold, legal_hold_reason, legal_hold_since, contact_links)
       VALUES ($1, $2, 1, 'Held Evidence Of Erased User', 500, 'REMOVED', NOW() - INTERVAL '130 days', NOW() - INTERVAL '120 days', TRUE, 'POLICE_REPORT', NOW(), '{"line":"https://line.me/ti/p/~held"}')`,
      [heldDeletedUserItemId, oldHeldDeletedUser],
    );
    await owner.query(
      `INSERT INTO item_images (id, item_id, object_key, thumb_key, width, height, display_order)
       VALUES ($1, $2, $3, $4, 320, 240, 1)`,
      [heldDeletedUserImageId, heldDeletedUserItemId, heldImageKey, heldThumbKey],
    );
    await app.get(StorageAdapter).put(BUCKETS.images, heldImageKey, sampleJpeg, 'image/webp');
    await app.get(StorageAdapter).put(BUCKETS.images, heldThumbKey, sampleJpeg, 'image/webp');
    await owner.query(
      `INSERT INTO analytics_events (event_type, metadata, created_at) VALUES ('SEARCH_PERFORMED', '{}', NOW() - INTERVAL '40 days')`,
    );
    await owner.query(
      `INSERT INTO outbox (topic, payload, done_at) VALUES ('SEARCH_SYNC', '{}', NOW() - INTERVAL '10 days')`,
    );
    await owner.query(`INSERT INTO tags (name, is_predefined) VALUES ('orphan-nightly-tag', FALSE)`);
    await owner.query(
      `INSERT INTO takedown_requests (received_at, channel, requester, grounds, reference, item_id, item_title, status, reject_reason, recorded_by, decided_by, decided_at)
       VALUES (NOW() - INTERVAL '400 days', 'EMAIL', 'OTHER', 'OTHER', 'OLD-TD', $1, 'Old', 'REJECTED', 'OTHER', $2, $2, NOW() - INTERVAL '380 days')`,
      [oldEndedId, admin.userId],
    );
    await owner.query(
      `INSERT INTO announcements (message, link_url, tone, dismissible, starts_at, ends_at, created_by)
       VALUES ('Old Year Banner', NULL, 'INFO', TRUE, NOW() - INTERVAL '400 days', NOW() - INTERVAL '380 days', $1)`,
      [admin.userId],
    );
    const expiredVerificationId = randomUUID();
    const liveVerificationId = randomUUID();
    const liveVerificationUser = await createAuthedUser('nightly-live-verif-user');
    await owner.query(
      `INSERT INTO notification_email_verifications (id, user_id, email, expires_at)
       VALUES ($1, $2, 'expired@example.com', NOW() - INTERVAL '1 minute'),
              ($3, $4, 'live@example.com', NOW() + INTERVAL '5 minutes')`,
      [expiredVerificationId, seller.userId, liveVerificationId, liveVerificationUser.userId],
    );
    const oldNoticeId = randomUUID();
    const recentNoticeId = randomUUID();
    await owner.query(
      `INSERT INTO notifications (id, item_id, kind, created_at)
       VALUES ($1, $2, 'LISTING_EXPIRED', NOW() - INTERVAL '91 days'),
              ($3, $2, 'LISTING_RESTORED', NOW() - INTERVAL '89 days')`,
      [oldNoticeId, oldHeldId, recentNoticeId],
    );

    // Extra stale document in Meilisearch that does not exist in Postgres
    const ghostDocId = randomUUID();
    await search
      .client(search.writeKey)
      .index(INDEX_UID)
      .addDocuments([{ id: ghostDocId, title: 'Ghost Listing', status: 'ACTIVE', expiresAtUnix: 9999999999 }])
      .waitTask();

    await runCompiledJob('nightly.js');
    // The reconcile queues SEARCH_SYNC for stale documents; the outbox removes them.
    await drainOutbox();
    await waitForMeiliIdle(search);

    const remainingOld = await owner.query<{ id: string }>(
      `SELECT id FROM items WHERE id = ANY($1::uuid[])`,
      [[oldEndedId, oldHeldId]],
    );
    expect(remainingOld.rows.map((r) => r.id)).toEqual([oldHeldId]);

    const remainingErased = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM users WHERE id = $1`,
      [oldDeletedUser],
    );
    expect(remainingErased.rows[0]!.count).toBe(0);

    const preservedHeldUserAndItem = await owner.query<{ userCount: number; itemCount: number }>(
      `SELECT (SELECT COUNT(*)::int FROM users WHERE id = $1) AS "userCount",
              (SELECT COUNT(*)::int FROM items WHERE id = $2 AND legal_hold) AS "itemCount"`,
      [oldHeldDeletedUser, heldDeletedUserItemId],
    );
    expect(preservedHeldUserAndItem.rows[0]).toEqual({ userCount: 1, itemCount: 1 });
    expect(await s3Exists(storage, BUCKETS.images, heldImageKey)).toBe(true);

    const orphanTag = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM tags WHERE name = 'orphan-nightly-tag'`,
    );
    expect(orphanTag.rows[0]!.count).toBe(0);

    const oldTd = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM takedown_requests WHERE reference = 'OLD-TD'`,
    );
    expect(oldTd.rows[0]!.count).toBe(0);

    const oldAnn = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM announcements WHERE message = 'Old Year Banner'`,
    );
    expect(oldAnn.rows[0]!.count).toBe(0);

    const remainingVerifications = await owner.query<{ id: string }>(
      `SELECT id FROM notification_email_verifications WHERE id = ANY($1::uuid[])`,
      [[expiredVerificationId, liveVerificationId]],
    );
    expect(remainingVerifications.rows.map((r) => r.id)).toEqual([liveVerificationId]);

    const remainingNotices = await owner.query<{ id: string }>(
      `SELECT id FROM notifications WHERE id = ANY($1::uuid[])`,
      [[oldNoticeId, recentNoticeId]],
    );
    expect(remainingNotices.rows.map((r) => r.id)).toEqual([recentNoticeId]);

    // Ghost document was removed from Meilisearch by reconcile step
    const docs = await search.client(search.writeKey).index(INDEX_UID).getDocuments({ limit: 100 });
    expect(docs.results.some((d) => d['id'] === ghostDocId)).toBe(false);

    // Verify orphaned image deletion via JobsService with orphanMinAgeMs=0 (freshly uploaded orphan)
    const orphanKey = `items/${randomUUID()}/orphan-full.webp`;
    await app.get(StorageAdapter).put(BUCKETS.images, orphanKey, sampleJpeg, 'image/webp');
    expect(await s3Exists(storage, BUCKETS.images, orphanKey)).toBe(true);
    // Run step via owner role isn't needed for orphan delete test; run directly through owner app or check nightly summary:
    // Create a minimal owner JobsService run to verify orphan deletion with minAge=0
    const ownerApp = await createApp(
      makeConfig(database, storage, search, {
        DATABASE_URL: database.url,
        RUN_STARTUP_CHECKS: 'false',
      }),
    );
    try {
      const summary = await ownerApp.get(JobsService).runNightly({ orphanMinAgeMs: 0 });
      expect(summary.failedSteps).toEqual([]);
      expect(await s3Exists(storage, BUCKETS.images, orphanKey)).toBe(false);
    } finally {
      await ownerApp.close();
    }
  });

  it('runs compiled dist/jobs/reindex.js to rebuild Meilisearch from live Postgres rows', async () => {
    const seller = await createAuthedUser('reindex-seller');
    const liveItem = await publishListing(seller.userId, seller.token, {
      title: 'จักรยานพับได้สำหรับทดสอบ Reindex',
    });

    // Clear Meilisearch completely so the item is missing
    await search.client(search.writeKey).index(INDEX_UID).deleteAllDocuments().waitTask();

    const before = await app.inject({
      method: 'GET',
      url: `/v1/items?q=${encodeURIComponent('จักรยานพับได้')}`,
      headers: headers(),
    });
    expect(before.json().items).toHaveLength(0);

    // Run compiled reindex.js with master key (zero-downtime items_new swap)
    await runCompiledJob('reindex.js');

    const after = await app.inject({
      method: 'GET',
      url: `/v1/items?q=${encodeURIComponent('จักรยานพับได้')}`,
      headers: headers(),
    });
    expect(after.json().items.map((i: { id: string }) => i.id)).toContain(liveItem.id);
  });

  it('runs compiled dist/jobs/reindex.js in write-key mode (no MEILI_MASTER_KEY) without wiping existing live docs', async () => {
    const seller = await createAuthedUser('reindex-writekey-seller');
    const keptItem = await publishListing(seller.userId, seller.token, {
      title: 'โคมไฟตั้งโต๊ะสำหรับทดสอบ WriteKey Keep',
    });
    const missingItem = await publishListing(seller.userId, seller.token, {
      title: 'พัดลมตั้งโต๊ะสำหรับทดสอบ WriteKey Missing',
    });
    await app.get(OutboxService).processBatch();
    await waitForMeiliIdle(search);

    // Simulate drift: delete one live listing from Meilisearch and inject a stale document not in Postgres.
    const staleId = randomUUID();
    const writer = search.client(search.writeKey).index(INDEX_UID);
    await writer.deleteDocument(missingItem.id).waitTask();
    await writer
      .addDocuments([
        {
          id: staleId,
          title: 'สินค้าเก่าที่ถูกลบไปแล้ว Ghost',
          description: '',
          tags: [],
          priceThb: 999,
          categoryId: 2,
          dormBuildingId: 1,
          status: 'ACTIVE',
          expiresAtUnix: Math.floor(Date.now() / 1000) + 86_400,
          publishedAtUnix: Math.floor(Date.now() / 1000),
          sellerVerified: true,
          coverImageBaseUrl: `http://${storage.imgHost}/items/${staleId}/${randomUUID()}`,
        },
      ])
      .waitTask();

    // Production containers omit MEILI_MASTER_KEY and rely solely on MEILI_WRITE_KEY.
    await runCompiledJob('reindex.js', { MEILI_MASTER_KEY: '' });

    const [keptRes, missingRes, staleRes] = await Promise.all([
      app.inject({
        method: 'GET',
        url: `/v1/items?q=${encodeURIComponent('WriteKey Keep')}`,
        headers: headers(),
      }),
      app.inject({
        method: 'GET',
        url: `/v1/items?q=${encodeURIComponent('WriteKey Missing')}`,
        headers: headers(),
      }),
      app.inject({
        method: 'GET',
        url: `/v1/items?q=${encodeURIComponent('Ghost')}`,
        headers: headers(),
      }),
    ]);

    expect(keptRes.json().items.map((i: { id: string }) => i.id)).toContain(keptItem.id);
    expect(missingRes.json().items.map((i: { id: string }) => i.id)).toContain(missingItem.id);
    expect(staleRes.json().items.map((i: { id: string }) => i.id)).not.toContain(staleId);

    const remainingIds = (
      await search.client(search.writeKey).index<{ id: string }>(INDEX_UID).getDocuments({
        fields: ['id'],
        limit: 1000,
      })
    ).results.map((d) => d.id);
    expect(remainingIds).toContain(keptItem.id);
    expect(remainingIds).toContain(missingItem.id);
    expect(remainingIds).not.toContain(staleId);
  });

  it('runs compiled dist/jobs/reapply-erasures.js after a simulated backup restore', async () => {
    const restoredUser = await createAuthedUser('restored-erased-user');
    const restoredItem = await publishListing(restoredUser.userId, restoredUser.token, {
      title: 'สินค้าจาก Snapshot ก่อนลบแอค',
    });
    const avUpload = await putRawUpload(restoredUser.userId);
    await app.inject({
      method: 'PUT',
      url: '/v1/me/avatar',
      headers: headers({ authorization: `Session ${restoredUser.token}` }),
      payload: { uploadId: avUpload },
    });

    const itemImgKey = `items/${restoredItem.id}/${restoredItem.images[0]!.id}-full.webp`;
    const avatarKey = (
      await owner.query<{ object_key: string }>(
        `SELECT object_key FROM user_avatars WHERE user_id = $1 AND purge_status = 'NONE'`,
        [restoredUser.userId],
      )
    ).rows[0]!.object_key;

    // Seed notification email and pending verification on the restored user to confirm erasure clears both
    await owner.query(
      `INSERT INTO notification_emails (user_id, email) VALUES ($1, 'restored-notify@example.com')`,
      [restoredUser.userId],
    );
    await owner.query(
      `INSERT INTO notification_email_verifications (id, user_id, email, expires_at)
       VALUES ($1, $2, 'restored-pending@example.com', NOW() + INTERVAL '10 minutes')`,
      [randomUUID(), restoredUser.userId],
    );

    // Simulate restore.sh copying an erasure record into a restored database where the user row is still ACTIVE
    await owner.query(
      `INSERT INTO erasures (user_id, google_id, email)
       SELECT id, google_id, email FROM users WHERE id = $1`,
      [restoredUser.userId],
    );

    await runCompiledJob('reapply-erasures.js');

    // User PII scrubbed back to DELETED, listing REMOVED, Garage media gone, ACCOUNT_DELETED logged with reapplied=true
    const userRow = await owner.query<{ status: string; email: string | null; public_name: string | null }>(
      `SELECT status, email, public_name FROM users WHERE id = $1`,
      [restoredUser.userId],
    );
    expect(userRow.rows[0]).toEqual({ status: 'DELETED', email: null, public_name: null });

    expect(
      (await owner.query(`SELECT 1 FROM notification_emails WHERE user_id = $1`, [restoredUser.userId])).rows,
    ).toEqual([]);
    expect(
      (await owner.query(`SELECT 1 FROM notification_email_verifications WHERE user_id = $1`, [restoredUser.userId]))
        .rows,
    ).toEqual([]);

    const itemRow = await owner.query<{ status: string; contact_links: unknown }>(
      `SELECT status, contact_links FROM items WHERE id = $1`,
      [restoredItem.id],
    );
    expect(itemRow.rows[0]).toEqual({ status: 'REMOVED', contact_links: null });

    expect(await s3Exists(storage, BUCKETS.images, itemImgKey)).toBe(false);
    expect(await s3Exists(storage, BUCKETS.images, avatarKey)).toBe(false);

    const logRow = await owner.query<{ actor_type: string; metadata: Record<string, unknown> }>(
      `SELECT actor_type, metadata FROM access_logs WHERE target_id = $1 AND event_type = 'ACCOUNT_DELETED'`,
      [restoredUser.userId],
    );
    expect(logRow.rows).toHaveLength(1);
    expect(logRow.rows[0]!.actor_type).toBe('SYSTEM');
    expect(logRow.rows[0]!.metadata['reapplied']).toBe(true);

    // Ensure OutboxService cleans Meilisearch cleanly too
    await app.get(OutboxService).processBatch();

    // Re-running reapply-erasures (as app_owner) when all erasures are already DELETED reports 0 reapplied users
    const ownerApp = await createApp(
      makeConfig(database, storage, search, {
        DATABASE_URL: database.url,
        RUN_STARTUP_CHECKS: 'false',
      }),
    );
    try {
      const rerun = await ownerApp.get(JobsService).runReapplyErasures();
      expect(rerun.reappliedUserIds).toEqual([]);
    } finally {
      await ownerApp.close();
    }

    // Also verifies re-applying erasure on a BANNED user clears banned_reason without violating users_banned_have_reason
    const bannedRestoredUser = await createAuthedUser('restored-banned-erased-user');
    await owner.query(
      `UPDATE users SET status = 'BANNED', banned_reason = 'SCAM' WHERE id = $1`,
      [bannedRestoredUser.userId],
    );
    await owner.query(
      `INSERT INTO erasures (user_id, google_id, email)
       SELECT id, google_id, email FROM users WHERE id = $1`,
      [bannedRestoredUser.userId],
    );

    await runCompiledJob('reapply-erasures.js');

    const bannedScrubbed = await owner.query<{
      status: string;
      banned_reason: string | null;
      email: string | null;
      google_id: string | null;
    }>(`SELECT status, banned_reason, email, google_id FROM users WHERE id = $1`, [
      bannedRestoredUser.userId,
    ]);
    expect(bannedScrubbed.rows[0]).toEqual({
      status: 'DELETED',
      banned_reason: null,
      email: null,
      google_id: null,
    });
  });

  it('caps outbox and purge retry backoff without Postgres interval/smallint overflow at high attempt counts', async () => {
    const seller = await createAuthedUser('backoff-overflow-seller');
    const item = await publishListing(seller.userId, seller.token, { title: 'Backoff Overflow Item' });
    const imgId = item.images[0]!.id;

    // Force high attempt counts that previously overflowed POWER(2, attempts) * INTERVAL and SMALLINT
    await owner.query(
      `UPDATE item_images
       SET purge_status = 'PENDING', purge_attempts = 40, next_attempt_at = NOW()
       WHERE id = $1`,
      [imgId],
    );
    const outboxInsert = await owner.query<{ id: string }>(
      `INSERT INTO outbox (topic, payload, attempts, next_attempt_at)
       VALUES ('ADMIN_ALERT', '{"kind":"TEST","message":"x"}', 32767, NOW())
       RETURNING id::text AS id`,
    );
    const outboxId = outboxInsert.rows[0]!.id;

    const brokenApp = await createApp(
      makeConfig(database, storage, search, {
        S3_INTERNAL_ENDPOINT: 'http://127.0.0.1:1',
        ADMIN_ALERT_WEBHOOK_URL: 'http://127.0.0.1:1',
        RUN_STARTUP_CHECKS: 'false',
      }),
    );
    try {
      await expect(brokenApp.get(PurgeService).processBatch()).resolves.toMatchObject({ images: 1 });
      await expect(brokenApp.get(OutboxService).processBatch()).resolves.toBeGreaterThanOrEqual(1);
    } finally {
      await brokenApp.close();
    }

    const imgRow = await owner.query<{ purge_attempts: number; next_attempt_at: Date }>(
      `SELECT purge_attempts, next_attempt_at FROM item_images WHERE id = $1`,
      [imgId],
    );
    expect(imgRow.rows[0]!.purge_attempts).toBe(41);
    expect(imgRow.rows[0]!.next_attempt_at.getTime()).toBeGreaterThan(Date.now() + 23 * 3_600_000);

    const outboxRow = await owner.query<{ attempts: number; next_attempt_at: Date }>(
      `SELECT attempts, next_attempt_at FROM outbox WHERE id = $1`,
      [outboxId],
    );
    expect(outboxRow.rows[0]!.attempts).toBe(32767);
    expect(outboxRow.rows[0]!.next_attempt_at.getTime()).toBeGreaterThan(Date.now() + 5 * 3_600_000);

    await owner.query(`DELETE FROM outbox WHERE id = $1`, [outboxId]);
    await owner.query(`UPDATE item_images SET next_attempt_at = NOW() WHERE id = $1`, [imgId]);
    await app.get(PurgeService).processBatch();
  });

  it('reindexes multiple batches via keyset pagination in JobsService.runReindex', async () => {
    const seller = await createAuthedUser('keyset-reindex-seller');
    const a = await publishListing(seller.userId, seller.token, { title: 'Keyset Item Alpha' });
    const b = await publishListing(seller.userId, seller.token, { title: 'Keyset Item Beta' });
    const c = await publishListing(seller.userId, seller.token, { title: 'Keyset Item Gamma' });

    const { indexed } = await app.get(JobsService).runReindex(1);
    expect(indexed).toBeGreaterThanOrEqual(3);
    await waitForMeiliIdle(search);

    for (const item of [a, b, c]) {
      const doc = await search.client(search.masterKey).index(INDEX_UID).getDocument(item.id);
      expect(doc['id']).toBe(item.id);
    }
  });

  it('bumps items.updated_at on image-only and tag-only edits so nightly search_reconcile heals missed syncs', async () => {
    const seller = await createAuthedUser('reconcile-edit-seller');
    const published = await publishListing(seller.userId, seller.token, {
      title: 'โต๊ะอ่านหนังสือสำหรับทดสอบ Reconcile Edits',
      tags: ['initial-tag'],
    });
    await app.get(OutboxService).processBatch();
    await waitForMeiliIdle(search);

    const backdateUpdatedAt = async () => {
      await owner.query(
        `UPDATE items SET updated_at = NOW() - INTERVAL '5 days' WHERE id = $1`,
        [published.id],
      );
    };

    const dropPendingSearchSync = async () => {
      await owner.query(
        `UPDATE outbox SET done_at = NOW()
         WHERE done_at IS NULL AND topic = 'SEARCH_SYNC' AND payload->>'itemId' = $1`,
        [published.id],
      );
    };

    // 1. Tag-only edit on an item > 48h old
    await backdateUpdatedAt();
    const tagEditRes = await app.inject({
      method: 'PATCH',
      url: `/v1/items/${published.id}`,
      headers: headers({ authorization: `Session ${seller.token}` }),
      payload: { tags: ['healed-tag'] },
    });
    expect(tagEditRes.statusCode).toBe(200);

    const afterTagRow = await owner.query<{ recent: boolean }>(
      `SELECT (updated_at > NOW() - INTERVAL '1 minute') AS recent FROM items WHERE id = $1`,
      [published.id],
    );
    expect(afterTagRow.rows[0]!.recent).toBe(true);

    // Simulate failed/missed SEARCH_SYNC task before nightly reconcile runs
    await dropPendingSearchSync();
    const beforeTagReconcile = await app.inject({
      method: 'GET',
      url: '/v1/items?tags=healed-tag',
      headers: headers(),
    });
    expect(beforeTagReconcile.json().items.some((i: { id: string }) => i.id === published.id)).toBe(false);

    await runCompiledJob('nightly.js');
    await drainOutbox();
    await waitForMeiliIdle(search);

    const afterTagReconcile = await app.inject({
      method: 'GET',
      url: '/v1/items?tags=healed-tag',
      headers: headers(),
    });
    expect(afterTagReconcile.json().items.map((i: { id: string }) => i.id)).toContain(published.id);

    // 2. Image-only edit on an item > 48h old (replacing cover photo)
    await backdateUpdatedAt();
    const replacementUpload = await putRawUpload(seller.userId);
    const imgEditRes = await app.inject({
      method: 'PATCH',
      url: `/v1/items/${published.id}`,
      headers: headers({ authorization: `Session ${seller.token}` }),
      payload: { images: [{ uploadId: replacementUpload }] },
    });
    expect(imgEditRes.statusCode).toBe(200);
    const newCoverUrl = imgEditRes.json().coverImageBaseUrl as string;
    expect(newCoverUrl).not.toBe('');

    const afterImgRow = await owner.query<{ recent: boolean }>(
      `SELECT (updated_at > NOW() - INTERVAL '1 minute') AS recent FROM items WHERE id = $1`,
      [published.id],
    );
    expect(afterImgRow.rows[0]!.recent).toBe(true);

    await dropPendingSearchSync();
    const beforeImgReconcile = await app.inject({
      method: 'GET',
      url: '/v1/items?tags=healed-tag',
      headers: headers(),
    });
    const beforeDoc = (beforeImgReconcile.json().items as Array<{ id: string; coverImageBaseUrl: string }>).find(
      (i) => i.id === published.id,
    );
    expect(beforeDoc?.coverImageBaseUrl).not.toBe(newCoverUrl);

    await runCompiledJob('nightly.js');
    await drainOutbox();
    await waitForMeiliIdle(search);

    const afterImgReconcile = await app.inject({
      method: 'GET',
      url: '/v1/items?tags=healed-tag',
      headers: headers(),
    });
    const afterDoc = (afterImgReconcile.json().items as Array<{ id: string; coverImageBaseUrl: string }>).find(
      (i) => i.id === published.id,
    );
    expect(afterDoc?.coverImageBaseUrl).toBe(newCoverUrl);
  });
});

describe('maintenance jobs racing live API writes', () => {
  it('keeps a tag that a publish attaches while the nightly unused-tag cleanup runs', async () => {
    const seller = await createAuthedUser('tag-race-seller');
    const item = await publishListing(seller.userId, seller.token, { title: 'Tag Race Item', tags: [] });
    // An existing tag that no listing uses: exactly what the cleanup deletes.
    await owner.query(`INSERT INTO tags (name, is_predefined) VALUES ('race-tag', FALSE)`);

    const ownerDb = createDatabase(makeConfig(database, storage, search), 'owner');
    const publishTx = await app.get<Db>(DB).startTransaction().execute();
    let committed = false;
    try {
      await app.get(TagsRepository).replaceForItem(publishTx, item.id, ['race-tag']);

      // The cleanup starts while the publish transaction is still open, and must wait for it.
      const cleanup = ownerDb
        .transaction()
        .execute((tx) => new MaintenanceRepository().deleteUnusedTags(tx));
      await waitForLockWaiter();
      await publishTx.commit().execute();
      committed = true;
      await cleanup;
    } finally {
      if (!committed) await publishTx.rollback().execute();
      await ownerDb.destroy();
    }

    const tags = await owner.query<{ name: string }>(
      `SELECT t.name FROM item_tags it JOIN tags t ON t.id = it.tag_id WHERE it.item_id = $1`,
      [item.id],
    );
    expect(tags.rows.map((r) => r.name)).toEqual(['race-tag']);
  });

  it('keeps a listing in search when it is renewed while the nightly search reconcile runs', async () => {
    const seller = await createAuthedUser('reconcile-race-seller');
    const item = await publishListing(seller.userId, seller.token, { title: 'Reconcile Race Item' });
    await drainOutbox();
    await waitForMeiliIdle(search);
    // Expired an hour ago. Nothing syncs at expiry, so its document is still indexed.
    await owner.query(`UPDATE items SET expires_at = NOW() - INTERVAL '1 hour' WHERE id = $1`, [item.id]);

    const ownerApp = await createApp(
      makeConfig(database, storage, search, { DATABASE_URL: database.url, RUN_STARTUP_CHECKS: 'false' }),
    );
    try {
      const repo = ownerApp.get(MaintenanceRepository);
      const readLiveIds = repo.listLiveItemIdsForReconcile.bind(repo);
      vi.spyOn(repo, 'listLiveItemIdsForReconcile').mockImplementation(async (db) => {
        const snapshot = await readLiveIds(db);
        // Right after the reconcile reads Postgres, the seller renews and the outbox indexes it.
        const renewRes = await app.inject({
          method: 'POST',
          url: `/v1/items/${item.id}/renew`,
          headers: headers({ authorization: `Session ${seller.token}` }),
        });
        expect(renewRes.statusCode).toBe(200);
        await drainOutbox();
        await waitForMeiliIdle(search);
        return snapshot;
      });

      const summary = await ownerApp.get(JobsService).runNightly();
      expect(summary.failedSteps).toEqual([]);
    } finally {
      vi.restoreAllMocks();
      await ownerApp.close();
    }

    await drainOutbox();
    await waitForMeiliIdle(search);
    const doc = await search.client(search.masterKey).index(INDEX_UID).getDocument(item.id);
    expect(doc['id']).toBe(item.id);
  });

  it.each([
    ['master key', {}],
    ['write key', { MEILI_MASTER_KEY: '' }],
  ])(
    'removes a listing that ends while a reindex runs (%s)',
    async (mode, extraEnv) => {
      const seller = await createAuthedUser(`reindex-race-${mode.replace(' ', '-')}`);
      const item = await publishListing(seller.userId, seller.token, { title: `Reindex Race ${mode}` });
      await drainOutbox();
      await waitForMeiliIdle(search);

      const jobsApp = await createApp(
        makeConfig(database, storage, search, { ...extraEnv, RUN_STARTUP_CHECKS: 'false' }),
      );
      try {
        const repo = jobsApp.get(ItemsRepository);
        const readBatch = repo.listLiveSearchDocsBatch.bind(repo);
        let ended = false;
        vi.spyOn(repo, 'listLiveSearchDocsBatch').mockImplementation(async (db, limit, afterId) => {
          const rows = await readBatch(db, limit, afterId);
          if (!ended) {
            ended = true;
            // The seller marks it sold after the reindex has read it as live.
            const endRes = await app.inject({
              method: 'POST',
              url: `/v1/items/${item.id}/end`,
              headers: headers({ authorization: `Session ${seller.token}` }),
              payload: { outcome: 'SOLD' },
            });
            expect(endRes.statusCode).toBe(200);
            await drainOutbox();
            await waitForMeiliIdle(search);
          }
          return rows;
        });

        await jobsApp.get(JobsService).runReindex();
      } finally {
        vi.restoreAllMocks();
        await jobsApp.close();
      }

      await drainOutbox();
      await waitForMeiliIdle(search);
      await expect(
        search.client(search.masterKey).index(INDEX_UID).getDocument(item.id),
      ).rejects.toThrow();
    },
  );
});
