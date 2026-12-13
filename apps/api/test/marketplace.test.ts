import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { HeadObjectCommand } from '@aws-sdk/client-s3';
import { startDatabase, type TestDatabase } from '@chula-marketplace/db/testing';
import { INDEX_UID } from '@chula-marketplace/search';
import { startSearch, type TestSearch } from '@chula-marketplace/search/testing';
import { BUCKETS } from '@chula-marketplace/storage';
import { startStorage, type TestStorage } from '@chula-marketplace/storage/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import type pg from 'pg';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configureApp, createFastifyAdapter } from '../src/app-factory.ts';
import { AppModule } from '../src/app.module.ts';
import { AppError } from '../src/common/app-error.ts';
import { parseConfig, type Config } from '../src/common/config.ts';
import { createPinoLogger, NestPinoLogger } from '../src/common/logger.ts';
import { CONFIG } from '../src/common/tokens.ts';
import {
  GoogleAuthAdapter,
  type VerifiedGoogleClaims,
} from '../src/data/adapters/google-auth.adapter.ts';
import { StorageAdapter } from '../src/data/adapters/storage.adapter.ts';
import { ItemsService } from '../src/services/items.service.ts';
import { OutboxService } from '../src/services/outbox.service.ts';
import { PurgeService } from '../src/services/purge.service.ts';

const INTERNAL_TOKEN = 'marketplace-phase4-test-token';

class FakeGoogleAuthAdapter {
  async verifyIdToken(idToken: string): Promise<VerifiedGoogleClaims | null> {
    return JSON.parse(idToken) as VerifiedGoogleClaims;
  }
}

function makeConfig(
  database: TestDatabase,
  storage: TestStorage,
  search: TestSearch,
  extra: Partial<Record<string, string>> = {},
): Config {
  return parseConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    PORT: '8080',
    DATABASE_URL: database.apiUrl,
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
    EMAIL_PROVIDER: 'noop',
    WEB_BASE_URL: 'http://localhost:3000',
    RUN_STARTUP_CHECKS: 'true',
    RUN_WORKERS: 'false',
    ...extra,
  });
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

async function makeJpeg(color: { r: number; g: number; b: number }): Promise<Buffer> {
  return sharp({
    create: { width: 320, height: 240, channels: 3, background: color },
  })
    .jpeg()
    .withExif({ IFD0: { Make: 'PhoneCam' }, IFD3: { GPSLatitudeRef: 'N' } })
    .toBuffer();
}

async function uploadViaPresignedPost(
  slot: { url: string; fields: Record<string, string> },
  bytes: Buffer,
  contentType: string,
): Promise<Response> {
  const form = new FormData();
  for (const [k, v] of Object.entries(slot.fields)) {
    form.append(k, v);
  }
  form.append('file', new Blob([new Uint8Array(bytes)], { type: contentType }), 'photo.jpg');
  return fetch(slot.url, { method: 'POST', body: form });
}

async function waitForMeiliIdle(search: TestSearch): Promise<void> {
  const client = search.client(search.masterKey);
  for (let i = 0; i < 60; i++) {
    const tasks = await client.tasks.getTasks({ statuses: ['enqueued', 'processing'] });
    if (tasks.results.length === 0) return;
    await new Promise((r) => setTimeout(r, 50));
  }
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
let sampleJpeg1: Buffer;
let sampleJpeg2: Buffer;

const headers = (extra: Record<string, string> = {}) => ({
  'x-internal-token': INTERNAL_TOKEN,
  ...extra,
});

async function createAuthedUser(
  targetApp: NestFastifyApplication,
  sub: string,
  extraClaims: Partial<VerifiedGoogleClaims> = {},
): Promise<{ userId: string; token: string }> {
  const loginRes = await targetApp.inject({
    method: 'POST',
    url: '/v1/auth/google',
    headers: headers({ 'x-client-ip': `203.0.113.${Math.floor(Math.random() * 200) + 10}` }),
    payload: {
      idToken: JSON.stringify({
        sub,
        email: `${sub}@student.chula.ac.th`,
        email_verified: true,
        name: 'ณัฐ เจริญสุข',
        given_name: 'ณัฐ',
        family_name: 'เจริญสุข',
        hd: 'student.chula.ac.th',
        nonce: `nonce-${sub}`,
        ...extraClaims,
      }),
      nonce: `nonce-${sub}`,
    },
  });
  expect(loginRes.statusCode).toBe(200);
  const { sessionToken, user } = loginRes.json();

  const ackRes = await targetApp.inject({
    method: 'POST',
    url: '/v1/me/policy-acks',
    headers: headers({ authorization: `Session ${sessionToken}`, 'x-client-ip': '203.0.113.5' }),
  });
  expect(ackRes.statusCode).toBe(200);
  return { userId: user.id, token: sessionToken };
}

async function putRawUpload(userId: string, bytes: Buffer): Promise<string> {
  const uploadId = randomUUID();
  const s3 = app.get(StorageAdapter);
  await s3.put(BUCKETS.uploads, `${userId}/${uploadId}`, bytes, 'image/jpeg');
  return uploadId;
}

beforeAll(async () => {
  [database, storage, search, sampleJpeg1, sampleJpeg2] = await Promise.all([
    startDatabase(),
    startStorage(),
    startSearch(),
    makeJpeg({ r: 220, g: 50, b: 50 }),
    makeJpeg({ r: 50, g: 120, b: 220 }),
  ]);
  owner = await database.connect();
  app = await createApp(makeConfig(database, storage, search));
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

describe('uploads, publish, browse/search, detail, views, edit, renew, and end', () => {
  it('issues presigned POST slots, enforces the 6-upload cap, and discards uploads', async () => {
    const { token } = await createAuthedUser(app, 'upload-user');

    // Request 3 slots and upload directly to Garage via presigned POST
    const firstBatch = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: headers({ authorization: `Session ${token}` }),
      payload: {
        files: [
          { contentType: 'image/jpeg', size: sampleJpeg1.length },
          { contentType: 'image/jpeg', size: sampleJpeg1.length },
          { contentType: 'image/jpeg', size: sampleJpeg1.length },
        ],
      },
    });
    expect(firstBatch.statusCode).toBe(200);
    const slots1 = firstBatch.json().slots;
    expect(slots1).toHaveLength(3);
    for (const slot of slots1) {
      const up = await uploadViaPresignedPost(slot, sampleJpeg1, 'image/jpeg');
      expect(up.status).toBe(204);
    }

    // Upload 3 more -> total 6 unpublished uploads
    const secondBatch = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: headers({ authorization: `Session ${token}` }),
      payload: {
        files: [
          { contentType: 'image/jpeg', size: sampleJpeg1.length },
          { contentType: 'image/jpeg', size: sampleJpeg1.length },
          { contentType: 'image/jpeg', size: sampleJpeg1.length },
        ],
      },
    });
    expect(secondBatch.statusCode).toBe(200);
    for (const slot of secondBatch.json().slots) {
      const up = await uploadViaPresignedPost(slot, sampleJpeg1, 'image/jpeg');
      expect(up.status).toBe(204);
    }

    // 7th upload slot is rejected with 409 UPLOAD_LIMIT_REACHED
    const seventh = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: headers({ authorization: `Session ${token}` }),
      payload: { files: [{ contentType: 'image/jpeg', size: sampleJpeg1.length }] },
    });
    expect(seventh.statusCode).toBe(409);
    expect(seventh.json().error.code).toBe('UPLOAD_LIMIT_REACHED');

    // Discard one upload -> now requesting 1 slot succeeds
    const discard = await app.inject({
      method: 'DELETE',
      url: `/v1/uploads/${slots1[0].uploadId}`,
      headers: headers({ authorization: `Session ${token}` }),
    });
    expect(discard.statusCode).toBe(204);

    const retry = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: headers({ authorization: `Session ${token}` }),
      payload: { files: [{ contentType: 'image/jpeg', size: sampleJpeg1.length }] },
    });
    expect(retry.statusCode).toBe(200);
  });

  it('enforces the 6-upload cap across reserved slots before files are uploaded and frees consumed slots on publish', async () => {
    const { token } = await createAuthedUser(app, 'preupload-cap-user');

    const first = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: headers({ authorization: `Session ${token}` }),
      payload: {
        files: [
          { contentType: 'image/jpeg', size: sampleJpeg1.length },
          { contentType: 'image/jpeg', size: sampleJpeg1.length },
          { contentType: 'image/jpeg', size: sampleJpeg1.length },
        ],
      },
    });
    expect(first.statusCode).toBe(200);
    const firstSlots = first.json().slots;

    const second = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: headers({ authorization: `Session ${token}` }),
      payload: {
        files: [
          { contentType: 'image/jpeg', size: sampleJpeg1.length },
          { contentType: 'image/jpeg', size: sampleJpeg1.length },
          { contentType: 'image/jpeg', size: sampleJpeg1.length },
        ],
      },
    });
    expect(second.statusCode).toBe(200);
    const secondSlots = second.json().slots;

    // 7th slot must be rejected even though none of the 6 slots were uploaded to Garage yet.
    const blocked = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: headers({ authorization: `Session ${token}` }),
      payload: { files: [{ contentType: 'image/jpeg', size: sampleJpeg1.length }] },
    });
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().error.code).toBe('UPLOAD_LIMIT_REACHED');

    // Upload only one slot and publish a listing with it -> consumes that slot, leaving 5.
    const uploaded = await uploadViaPresignedPost(firstSlots[0], sampleJpeg1, 'image/jpeg');
    expect(uploaded.status).toBe(204);

    const published = await app.inject({
      method: 'POST',
      url: '/v1/items',
      headers: headers({ authorization: `Session ${token}` }),
      payload: {
        title: 'โคมไฟตั้งโต๊ะ LED',
        description: 'สภาพใหม่',
        priceThb: 250,
        categoryId: 2,
        dormBuildingId: 2,
        tags: ['lamp'],
        contactLinks: { line: 'preupload_seller' },
        uploadIds: [firstSlots[0].uploadId],
        contactVisibilityAck: true,
        saveContactsAsDefault: false,
      },
    });
    expect(published.statusCode).toBe(201);

    // One slot freed on publish -> requesting 1 slot succeeds, requesting 2 does not.
    const twoTooMany = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: headers({ authorization: `Session ${token}` }),
      payload: {
        files: [
          { contentType: 'image/jpeg', size: sampleJpeg1.length },
          { contentType: 'image/jpeg', size: sampleJpeg1.length },
        ],
      },
    });
    expect(twoTooMany.statusCode).toBe(409);
    expect(twoTooMany.json().error.code).toBe('UPLOAD_LIMIT_REACHED');

    const oneOk = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: headers({ authorization: `Session ${token}` }),
      payload: { files: [{ contentType: 'image/jpeg', size: sampleJpeg1.length }] },
    });
    expect(oneOk.statusCode).toBe(200);

    // Discarding an un-uploaded slot also frees capacity immediately.
    const discard = await app.inject({
      method: 'DELETE',
      url: `/v1/uploads/${secondSlots[0].uploadId}`,
      headers: headers({ authorization: `Session ${token}` }),
    });
    expect(discard.statusCode).toBe(204);

    const afterDiscard = await app.inject({
      method: 'POST',
      url: '/v1/uploads',
      headers: headers({ authorization: `Session ${token}` }),
      payload: { files: [{ contentType: 'image/jpeg', size: sampleJpeg1.length }] },
    });
    expect(afterDiscard.statusCode).toBe(200);
  });

  it('re-syncs Meilisearch sellerVerified when seller verification status changes on Google login', async () => {
    const { userId, token } = await createAuthedUser(app, 'verify-flip-seller');
    const uploadId = await putRawUpload(userId, sampleJpeg1);

    const pub = await app.inject({
      method: 'POST',
      url: '/v1/items',
      headers: headers({ authorization: `Session ${token}` }),
      payload: {
        title: 'โต๊ะพับญี่ปุ่น',
        description: 'ใช้งานน้อย',
        priceThb: 300,
        categoryId: 2,
        dormBuildingId: 2,
        tags: ['table'],
        contactLinks: { line: 'verify_flip_seller' },
        uploadIds: [uploadId],
        contactVisibilityAck: true,
        saveContactsAsDefault: false,
      },
    });
    expect(pub.statusCode).toBe(201);
    const itemId = pub.json().id as string;

    await app.get(OutboxService).processBatch();
    await waitForMeiliIdle(search);
    const initialDoc = await search.client(search.masterKey).index(INDEX_UID).getDocument(itemId);
    expect(initialDoc['sellerVerified']).toBe(true);

    // Subsequent Google login loses the Chula hd claim -> isChulaVerified flips to false.
    const flipLogin = await app.inject({
      method: 'POST',
      url: '/v1/auth/google',
      headers: headers({ 'x-client-ip': '203.0.113.88' }),
      payload: {
        idToken: JSON.stringify({
          sub: 'verify-flip-seller',
          email: 'verify-flip-seller@gmail.com',
          email_verified: true,
          name: 'Test Seller',
          given_name: 'Test',
          family_name: 'Seller',
          nonce: 'nonce-verify-flip-2',
        }),
        nonce: 'nonce-verify-flip-2',
      },
    });
    expect(flipLogin.statusCode).toBe(200);
    expect(flipLogin.json().user.isChulaVerified).toBe(false);

    await app.get(OutboxService).processBatch();
    await waitForMeiliIdle(search);
    const updatedDoc = await search.client(search.masterKey).index(INDEX_UID).getDocument(itemId);
    expect(updatedDoc['sellerVerified']).toBe(false);
  });

  it('publishes, syncs to Meilisearch, respects privacy rules, records views, edits, renews, and ends', async () => {
    const { userId, token } = await createAuthedUser(app, 'seller-flow');
    const u1 = await putRawUpload(userId, sampleJpeg1);
    const u2 = await putRawUpload(userId, sampleJpeg2);

    // Publish with saveContactsAsDefault = true
    const pub = await app.inject({
      method: 'POST',
      url: '/v1/items',
      headers: headers({ authorization: `Session ${token}`, 'x-client-ip': '203.0.113.11' }),
      payload: {
        title: 'พัดลม Hatari 16 นิ้ว',
        description: 'ใช้งานปกติ\nรับของได้ที่ตึกจำปา',
        priceThb: 450,
        categoryId: 2, // appliances
        dormBuildingId: 2, // champa
        tags: ['#Hatari', 'พัดลม', 'hatari'],
        contactLinks: { line: 'Nat.Chula_1', instagram: '@nat_dorm' },
        uploadIds: [u1, u2],
        contactVisibilityAck: true,
        saveContactsAsDefault: true,
      },
    });
    expect(pub.statusCode).toBe(201);
    const created = pub.json();
    expect(created.status).toBe('ACTIVE');
    expect(created.phase).toBe('LIVE');
    expect(created.tags).toEqual(['hatari', 'พัดลม']);
    expect(created.contactLinks).toEqual({
      line: 'https://line.me/ti/p/~nat.chula_1',
      instagram: 'https://www.instagram.com/nat_dorm/',
    });
    expect(created.images).toHaveLength(2);

    // Saved contacts updated on account and logged without values
    const me = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: headers({ authorization: `Session ${token}` }),
    });
    expect(me.json().profile.defaultContactLinks).toEqual(created.contactLinks);
    expect(me.json().quota).toEqual({ live: 1, max: 5 });

    const savedLog = await owner.query<{ metadata: Record<string, unknown> }>(
      `SELECT metadata FROM access_logs WHERE actor_id = $1 AND event_type = 'DEFAULT_CONTACTS_SAVED'`,
      [userId],
    );
    expect(savedLog.rows).toHaveLength(1);
    expect(JSON.stringify(savedLog.rows[0]!.metadata)).not.toContain('nat.chula_1');

    // Processed full + thumb WebPs exist in Garage `images` bucket
    const img1Full = `items/${created.id}/${created.images[0].id}-full.webp`;
    const img1Thumb = `items/${created.id}/${created.images[0].id}-thumb.webp`;
    expect(await s3Exists(storage, BUCKETS.images, img1Full)).toBe(true);
    expect(await s3Exists(storage, BUCKETS.images, img1Thumb)).toBe(true);

    // Process SEARCH_SYNC outbox
    const processed = await app.get(OutboxService).processBatch();
    expect(processed).toBeGreaterThanOrEqual(1);
    await waitForMeiliIdle(search);

    // Raw Meilisearch document must never carry seller name or contact links
    const meiliDoc = await search.client(search.masterKey).index(INDEX_UID).getDocument(created.id);
    expect(meiliDoc['sellerName']).toBeUndefined();
    expect(meiliDoc['contactLinks']).toBeUndefined();
    expect(meiliDoc['defaultContactLinks']).toBeUndefined();

    // Browse & Thai/mixed search via GET /v1/items
    const browse = await app.inject({
      method: 'GET',
      url: '/v1/items?q=พัดลม%20hatari&category=appliances&dorm=champa&tags=hatari&minPrice=100&maxPrice=1000',
      headers: headers({ 'x-client-ip': '203.0.113.50' }),
    });
    expect(browse.statusCode).toBe(200);
    const browseBody = browse.json();
    expect(browseBody.source).toBe('search');
    expect(browseBody.items).toHaveLength(1);
    expect(browseBody.items[0].id).toBe(created.id);
    expect(browseBody.items[0].sellerName).toBeUndefined();
    expect(browseBody.items[0].contactLinks).toBeUndefined();

    // Empty-search analytics & purpose=SUGGESTION rules
    await owner.query(`DELETE FROM analytics_events`);
    const zeroSearch = await app.inject({
      method: 'GET',
      url: '/v1/items?q=ไม่มีของชิ้นนี้แน่นอน&dorm=champa',
      headers: headers({ 'x-client-ip': '203.0.113.51' }),
    });
    expect(zeroSearch.statusCode).toBe(200);
    expect(zeroSearch.json().total).toBe(0);

    const suggestion = await app.inject({
      method: 'GET',
      url: '/v1/items?q=พัดลม&limit=4&purpose=SUGGESTION',
      headers: headers({ 'x-client-ip': '203.0.113.51' }),
    });
    expect(suggestion.statusCode).toBe(200);
    expect(suggestion.json().items).toHaveLength(1);

    const analyticsRows = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM analytics_events WHERE event_type = 'SEARCH_PERFORMED'`,
    );
    expect(analyticsRows.rows[0]!.count).toBe(1); // SUGGESTION wrote none

    const badSuggestion1 = await app.inject({
      method: 'GET',
      url: '/v1/items?purpose=SUGGESTION&limit=4',
      headers: headers(),
    });
    expect(badSuggestion1.statusCode).toBe(400);
    const badSuggestion2 = await app.inject({
      method: 'GET',
      url: '/v1/items?q=พัดลม&purpose=SUGGESTION&limit=5',
      headers: headers(),
    });
    expect(badSuggestion2.statusCode).toBe(400);

    // Public detail returns sellerName but never contactLinks, email, or full displayName
    const detail = await app.inject({
      method: 'GET',
      url: `/v1/items/${created.id}`,
      headers: headers({ 'x-client-ip': '203.0.113.52' }),
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({
      id: created.id,
      sellerName: 'ณัฐ จ.',
      sellerAvatarUrl: null,
      tags: ['hatari', 'พัดลม'],
    });
    expect(detail.json().contactLinks).toBeUndefined();
    expect(detail.json().email).toBeUndefined();
    expect(detail.json().displayName).toBeUndefined();

    // Daily view counter deduplicates per IP per day
    await app.inject({
      method: 'POST',
      url: `/v1/items/${created.id}/views`,
      headers: headers({ 'x-client-ip': '203.0.113.70' }),
    });
    await app.inject({
      method: 'POST',
      url: `/v1/items/${created.id}/views`,
      headers: headers({ 'x-client-ip': '203.0.113.70' }),
    });
    await app.inject({
      method: 'POST',
      url: `/v1/items/${created.id}/views`,
      headers: headers({ 'x-client-ip': '203.0.113.71' }),
    });
    const viewRow = await owner.query<{ views: number }>(
      `SELECT views FROM item_daily_views WHERE item_id = $1`,
      [created.id],
    );
    expect(viewRow.rows[0]!.views).toBe(2);

    // Edit: update price & replace image 1 with a new upload while keeping image 2 first
    const u3 = await putRawUpload(userId, sampleJpeg1);
    const edited = await app.inject({
      method: 'PATCH',
      url: `/v1/items/${created.id}`,
      headers: headers({ authorization: `Session ${token}` }),
      payload: {
        priceThb: 400,
        images: [{ imageId: created.images[1].id }, { uploadId: u3 }],
      },
    });
    expect(edited.statusCode).toBe(200);
    const editedBody = edited.json();
    expect(editedBody.priceThb).toBe(400);
    expect(editedBody.expiresAt).toBe(created.expiresAt);
    expect(editedBody.publishedAt).toBe(created.publishedAt);
    expect(editedBody.images).toHaveLength(2);
    expect(editedBody.images[0].id).toBe(created.images[1].id);
    // Dropped image 1 was immediately purged from Garage
    expect(await s3Exists(storage, BUCKETS.images, img1Full)).toBe(false);
    expect(await s3Exists(storage, BUCKETS.images, img1Thumb)).toBe(false);

    // Renew while still LIVE -> 409 RENEW_NOT_AVAILABLE
    const renewLive = await app.inject({
      method: 'POST',
      url: `/v1/items/${created.id}/renew`,
      headers: headers({ authorization: `Session ${token}` }),
    });
    expect(renewLive.statusCode).toBe(409);
    expect(renewLive.json().error.code).toBe('RENEW_NOT_AVAILABLE');

    // Backdate into 72h grace window -> appears on expired tab, 404 publicly, renew succeeds
    await owner.query(
      `UPDATE items SET expires_at = NOW() - INTERVAL '24 hours' WHERE id = $1`,
      [created.id],
    );
    const expiredTab = await app.inject({
      method: 'GET',
      url: '/v1/me/items?tab=expired',
      headers: headers({ authorization: `Session ${token}` }),
    });
    expect(expiredTab.statusCode).toBe(200);
    expect(expiredTab.json().items.map((i: { id: string }) => i.id)).toContain(created.id);

    const hiddenPublic = await app.inject({
      method: 'GET',
      url: `/v1/items/${created.id}`,
      headers: headers(),
    });
    expect(hiddenPublic.statusCode).toBe(404);

    const editExpired = await app.inject({
      method: 'PATCH',
      url: `/v1/items/${created.id}`,
      headers: headers({ authorization: `Session ${token}` }),
      payload: { priceThb: 350 },
    });
    expect(editExpired.statusCode).toBe(409);
    expect(editExpired.json().error.code).toBe('INVALID_STATE');

    const renewed = await app.inject({
      method: 'POST',
      url: `/v1/items/${created.id}/renew`,
      headers: headers({ authorization: `Session ${token}` }),
    });
    expect(renewed.statusCode).toBe(200);
    expect(new Date(renewed.json().expiresAt).getTime()).toBeGreaterThan(Date.now());

    // End as SOLD -> contact_links NULL, images purged immediately, removed from search
    const img2Full = `items/${created.id}/${editedBody.images[0].id}-full.webp`;
    const ended = await app.inject({
      method: 'POST',
      url: `/v1/items/${created.id}/end`,
      headers: headers({ authorization: `Session ${token}` }),
      payload: { outcome: 'SOLD' },
    });
    expect(ended.statusCode).toBe(200);
    expect(await s3Exists(storage, BUCKETS.images, img2Full)).toBe(false);

    const endedRow = await owner.query<{ status: string; contact_links: unknown; ended_at: Date | null }>(
      `SELECT status, contact_links, ended_at FROM items WHERE id = $1`,
      [created.id],
    );
    expect(endedRow.rows[0]).toMatchObject({ status: 'SOLD', contact_links: null });
    expect(endedRow.rows[0]!.ended_at).toBeInstanceOf(Date);

    await app.get(OutboxService).processBatch();
    await waitForMeiliIdle(search);
    const afterEndSearch = await app.inject({
      method: 'GET',
      url: '/v1/items?q=Hatari',
      headers: headers(),
    });
    expect(afterEndSearch.json().items.some((i: { id: string }) => i.id === created.id)).toBe(false);
  });
});

describe('concurrency, runtime quota, fallback, and purge resilience invariants', () => {
  it('10 parallel publishes at MAX_ACTIVE_LISTINGS - 1 yield exactly 1 success and 9 QUOTA_EXCEEDED', async () => {
    const { userId } = await createAuthedUser(app, 'quota-race-seller');
    const itemsService = app.get(ItemsService);

    // Pre-seed 4 live listings (MAX_ACTIVE_LISTINGS = 5)
    for (let i = 0; i < 4; i++) {
      const uploadId = await putRawUpload(userId, sampleJpeg1);
      await itemsService.publish(
        {
          requestId: `seed-${i}`,
          actor: {
            userId,
            role: 'USER',
            sessionId: randomUUID(),
            sessionCreatedAt: new Date(),
            isChulaVerified: true,
            userCreatedAt: new Date(),
          },
          client: { ip: '203.0.113.80', ua: null, country: 'TH' },
        },
        {
          title: `Seed Listing ${i}`,
          description: '',
          priceThb: 100,
          categoryId: 1,
          dormBuildingId: 1,
          tags: [],
          contactLinks: { line: 'race_seller' },
          uploadIds: [uploadId],
          contactVisibilityAck: true,
        },
      );
    }

    const uploadIds = await Promise.all(Array.from({ length: 10 }, () => putRawUpload(userId, sampleJpeg1)));
    const results = await Promise.allSettled(
      uploadIds.map((uploadId, idx) =>
        itemsService.publish(
          {
            requestId: `race-${idx}`,
            actor: {
              userId,
              role: 'USER',
              sessionId: randomUUID(),
              sessionCreatedAt: new Date(),
              isChulaVerified: true,
              userCreatedAt: new Date(),
            },
            client: { ip: '203.0.113.80', ua: null, country: 'TH' },
          },
          {
            title: `Concurrent Listing ${idx}`,
            description: '',
            priceThb: 200,
            categoryId: 1,
            dormBuildingId: 1,
            tags: [],
            contactLinks: { line: 'race_seller' },
            uploadIds: [uploadId],
            contactVisibilityAck: true,
          },
        ),
      ),
    );

    const successes = results.filter((r) => r.status === 'fulfilled');
    const failures = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(9);
    for (const f of failures) {
      expect(f.reason).toBeInstanceOf(AppError);
      expect((f.reason as AppError).code).toBe('QUOTA_EXCEEDED');
      expect((f.reason as AppError).details).toEqual({ live: 5, max: 5 });
    }
  });

  it('renew racing grace-window purge claim never leaves a renewed listing with PENDING or PURGED images', async () => {
    const { userId } = await createAuthedUser(app, 'renew-race-seller');
    const itemsService = app.get(ItemsService);

    for (let iter = 0; iter < 200; iter++) {
      const itemId = randomUUID();
      const imageId = randomUUID();
      // Place item right at the 72-hour boundary so either renew or claim can win depending on race timing.
      await owner.query(
        `INSERT INTO items (id, seller_id, category_id, title, price_thb, contact_links, expires_at)
         VALUES ($1, $2, 1, 'Race Item', 300, '{"line":"https://line.me/ti/p/~race"}',
                 NOW() - INTERVAL '72 hours' + INTERVAL '2 milliseconds')`,
        [itemId, userId],
      );
      await owner.query(
        `INSERT INTO item_images (id, item_id, object_key, thumb_key, width, height, display_order)
         VALUES ($1, $2, $3, $4, 320, 240, 1)`,
        [imageId, itemId, `items/${itemId}/${imageId}-full.webp`, `items/${itemId}/${imageId}-thumb.webp`],
      );

      await Promise.allSettled([
        itemsService.renew(
          {
            requestId: `renew-${iter}`,
            actor: {
              userId,
              role: 'USER',
              sessionId: randomUUID(),
              sessionCreatedAt: new Date(),
              isChulaVerified: true,
              userCreatedAt: new Date(),
            },
            client: { ip: '203.0.113.81', ua: null, country: 'TH' },
          },
          itemId,
        ),
        itemsService.claimGraceWindowExpiredBatch(100),
      ]);

      const check = await owner.query<{ status: string; expires_at: Date; purge_status: string }>(
        `SELECT i.status, i.expires_at, ii.purge_status
         FROM items i JOIN item_images ii ON ii.item_id = i.id
         WHERE i.id = $1`,
        [itemId],
      );
      const row = check.rows[0]!;
      if (row.status === 'ACTIVE' && row.expires_at > new Date()) {
        expect(row.purge_status).toBe('NONE');
      }
      // Clean up so seller stays under quota for next iteration
      await owner.query(`DELETE FROM items WHERE id = $1`, [itemId]);
    }
  });

  it('lowering MAX_ACTIVE_LISTINGS keeps existing live items, blocks publish/renew, allows edit/end', async () => {
    const { userId, token } = await createAuthedUser(app, 'lower-quota-seller');

    // Create 5 live items + 1 grace item directly
    const liveIds: string[] = [];
    for (let i = 0; i < 5; i++) {
      const id = randomUUID();
      liveIds.push(id);
      await owner.query(
        `INSERT INTO items (id, seller_id, category_id, title, price_thb, contact_links, expires_at)
         VALUES ($1, $2, 1, $3, 100, '{"line":"https://line.me/ti/p/~q"}', NOW() + INTERVAL '10 days')`,
        [id, userId, `Lower Quota Live ${i}`],
      );
    }
    const graceId = randomUUID();
    await owner.query(
      `INSERT INTO items (id, seller_id, category_id, title, price_thb, contact_links, expires_at)
       VALUES ($1, $2, 1, 'Lower Quota Grace', 100, '{"line":"https://line.me/ti/p/~q"}', NOW() - INTERVAL '10 hours')`,
      [graceId, userId],
    );

    const loweredApp = await createApp(
      makeConfig(database, storage, search, {
        MAX_ACTIVE_LISTINGS: '3',
        RUN_STARTUP_CHECKS: 'false',
      }),
    );
    try {
      const me = await loweredApp.inject({
        method: 'GET',
        url: '/v1/me',
        headers: headers({ authorization: `Session ${token}` }),
      });
      expect(me.json().quota).toEqual({ live: 5, max: 3 });

      const renewBlocked = await loweredApp.inject({
        method: 'POST',
        url: `/v1/items/${graceId}/renew`,
        headers: headers({ authorization: `Session ${token}` }),
      });
      expect(renewBlocked.statusCode).toBe(409);
      expect(renewBlocked.json().error).toMatchObject({
        code: 'QUOTA_EXCEEDED',
        details: { live: 5, max: 3 },
      });

      // Edit still works while over the lowered limit
      const editOk = await loweredApp.inject({
        method: 'PATCH',
        url: `/v1/items/${liveIds[0]}`,
        headers: headers({ authorization: `Session ${token}` }),
        payload: { priceThb: 150 },
      });
      expect(editOk.statusCode).toBe(200);

      // End 3 items -> 2 live left -> publish succeeds once
      for (const id of liveIds.slice(0, 3)) {
        const endRes = await loweredApp.inject({
          method: 'POST',
          url: `/v1/items/${id}/end`,
          headers: headers({ authorization: `Session ${token}` }),
          payload: { outcome: 'SOLD' },
        });
        expect(endRes.statusCode).toBe(200);
      }

      const uploadId = await putRawUpload(userId, sampleJpeg1);
      const pubOk = await loweredApp.inject({
        method: 'POST',
        url: '/v1/items',
        headers: headers({ authorization: `Session ${token}` }),
        payload: {
          title: 'Published Under Lowered Cap',
          description: '',
          priceThb: 500,
          categoryId: 1,
          dormBuildingId: 1,
          tags: [],
          contactLinks: { line: 'lowered_ok' },
          uploadIds: [uploadId],
          contactVisibilityAck: true,
        },
      });
      expect(pubOk.statusCode).toBe(201);
    } finally {
      await loweredApp.close();
    }
  });

  it('retries failed image purges with backoff and succeeds once storage recovers', async () => {
    const { userId, token } = await createAuthedUser(app, 'purge-retry-seller');
    const uploadId = await putRawUpload(userId, sampleJpeg1);
    const pub = await app.inject({
      method: 'POST',
      url: '/v1/items',
      headers: headers({ authorization: `Session ${token}` }),
      payload: {
        title: 'Purge Resilience Item',
        description: '',
        priceThb: 250,
        categoryId: 1,
        dormBuildingId: 1,
        tags: [],
        contactLinks: { line: 'purge_retry' },
        uploadIds: [uploadId],
        contactVisibilityAck: true,
      },
    });
    expect(pub.statusCode).toBe(201);
    const item = pub.json();
    const fullKey = `items/${item.id}/${item.images[0].id}-full.webp`;

    // Point a separate app instance at an unreachable S3 endpoint to simulate Garage being down
    const brokenApp = await createApp(
      makeConfig(database, storage, search, {
        S3_INTERNAL_ENDPOINT: 'http://127.0.0.1:1',
        RUN_STARTUP_CHECKS: 'false',
      }),
    );
    try {
      const ended = await brokenApp.inject({
        method: 'POST',
        url: `/v1/items/${item.id}/end`,
        headers: headers({ authorization: `Session ${token}` }),
        payload: { outcome: 'REMOVED' },
      });
      expect(ended.statusCode).toBe(200);

      // First immediate purge failed -> row stays PENDING with purge_attempts = 1
      const after1 = await owner.query<{ purge_status: string; purge_attempts: number }>(
        `SELECT purge_status, purge_attempts FROM item_images WHERE item_id = $1`,
        [item.id],
      );
      expect(after1.rows[0]).toEqual({ purge_status: 'PENDING', purge_attempts: 1 });

      // Simulate backoff elapsing and retry again while storage is still down
      await owner.query(`UPDATE item_images SET next_attempt_at = NOW() WHERE item_id = $1`, [item.id]);
      await brokenApp.get(PurgeService).processBatch();
      const after2 = await owner.query<{ purge_status: string; purge_attempts: number }>(
        `SELECT purge_status, purge_attempts FROM item_images WHERE item_id = $1`,
        [item.id],
      );
      expect(after2.rows[0]).toEqual({ purge_status: 'PENDING', purge_attempts: 2 });
    } finally {
      await brokenApp.close();
    }

    // Storage is reachable again -> purge succeeds and object is gone from Garage
    await owner.query(`UPDATE item_images SET next_attempt_at = NOW() WHERE item_id = $1`, [item.id]);
    await app.get(PurgeService).processBatch();
    const afterRecovery = await owner.query<{ purge_status: string; purged_at: Date | null }>(
      `SELECT purge_status, purged_at FROM item_images WHERE item_id = $1`,
      [item.id],
    );
    expect(afterRecovery.rows[0]!.purge_status).toBe('PURGED');
    expect(afterRecovery.rows[0]!.purged_at).toBeInstanceOf(Date);
    expect(await s3Exists(storage, BUCKETS.images, fullKey)).toBe(false);
  });

  it('falls back to Postgres for browsing without q when Meilisearch stops, and returns 503 for q', async () => {
    const { userId, token } = await createAuthedUser(app, 'fallback-seller');
    const uploadId = await putRawUpload(userId, sampleJpeg1);
    const pub = await app.inject({
      method: 'POST',
      url: '/v1/items',
      headers: headers({ authorization: `Session ${token}` }),
      payload: {
        title: 'โคมไฟตั้งโต๊ะ',
        description: 'ไฟสีวอร์ม',
        priceThb: 180,
        categoryId: 3, // furniture
        dormBuildingId: 1, // champi
        tags: ['โคมไฟ'],
        contactLinks: { line: 'lamp_seller' },
        uploadIds: [uploadId],
        contactVisibilityAck: true,
      },
    });
    expect(pub.statusCode).toBe(201);
    const createdId = pub.json().id;

    // Stop Meilisearch completely
    await search.container.stop();

    // Browse without search query falls back to Postgres
    const fallback = await app.inject({
      method: 'GET',
      url: '/v1/items?category=furniture&dorm=champi&tags=โคมไฟ&sort=price_asc',
      headers: headers(),
    });
    expect(fallback.statusCode).toBe(200);
    const body = fallback.json();
    expect(body.source).toBe('database');
    expect(body.items.some((i: { id: string }) => i.id === createdId)).toBe(true);
    expect(body.items[0].sellerName).toBeUndefined();
    expect(body.items[0].contactLinks).toBeUndefined();

    // Search with query returns 503 SEARCH_UNAVAILABLE
    const searchDown = await app.inject({
      method: 'GET',
      url: '/v1/items?q=โคมไฟ',
      headers: headers(),
    });
    expect(searchDown.statusCode).toBe(503);
    expect(searchDown.json().error.code).toBe('SEARCH_UNAVAILABLE');
  });
});
