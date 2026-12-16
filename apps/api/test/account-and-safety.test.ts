import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { HeadObjectCommand } from '@aws-sdk/client-s3';
import { startDatabase, type TestDatabase } from '@chula-marketplace/db/testing';
import { RATE_LIMITS } from '@chula-marketplace/shared';
import { startSearch, type TestSearch } from '@chula-marketplace/search/testing';
import { BUCKETS } from '@chula-marketplace/storage';
import { startStorage, type TestStorage } from '@chula-marketplace/storage/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import pg from 'pg';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { configureApp, createFastifyAdapter } from '../src/app-factory.ts';
import { AppModule } from '../src/app.module.ts';
import { parseConfig, type Config } from '../src/common/config.ts';
import type { Limiters } from '../src/common/limiters.ts';
import { createPinoLogger, NestPinoLogger } from '../src/common/logger.ts';
import { CONFIG, LIMITERS } from '../src/common/tokens.ts';
import {
  GoogleAuthAdapter,
  type VerifiedGoogleClaims,
} from '../src/data/adapters/google-auth.adapter.ts';
import { StorageAdapter } from '../src/data/adapters/storage.adapter.ts';
import { AppError } from '../src/common/app-error.ts';
import { ContactService } from '../src/services/contact.service.ts';
import { ErasureService } from '../src/services/erasure.service.ts';
import { OutboxService } from '../src/services/outbox.service.ts';
import { ProfileService } from '../src/services/profile.service.ts';
import { ReportsService } from '../src/services/reports.service.ts';

const INTERNAL_TOKEN = 'account-safety-phase5-test-token';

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
    create: { width: 400, height: 400, channels: 3, background: color },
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
let ipCounter = 10;

function nextIp(): string {
  ipCounter = (ipCounter % 240) + 10;
  return `198.51.100.${ipCounter}`;
}

const headers = (extra: Record<string, string> = {}) => ({
  'x-internal-token': INTERNAL_TOKEN,
  ...extra,
});

async function createAuthedUser(
  targetApp: NestFastifyApplication,
  sub: string,
  options: {
    ackPolicies?: boolean;
    claims?: Partial<VerifiedGoogleClaims>;
  } = {},
): Promise<{ userId: string; token: string }> {
  const ip = nextIp();
  const loginRes = await targetApp.inject({
    method: 'POST',
    url: '/v1/auth/google',
    headers: headers({ 'x-client-ip': ip, 'x-client-ua': 'VitestBrowser/1.0' }),
    payload: {
      idToken: JSON.stringify({
        sub,
        email: `${sub}@student.chula.ac.th`,
        email_verified: true,
        name: 'ณัฐ เจริญสุข',
        given_name: 'ณัฐ',
        family_name: 'เจริญสุข',
        picture: 'https://lh3.googleusercontent.com/a/fake-google-avatar',
        hd: 'student.chula.ac.th',
        nonce: `nonce-${sub}`,
        ...options.claims,
      }),
      nonce: `nonce-${sub}`,
    },
  });
  expect(loginRes.statusCode).toBe(200);
  const { sessionToken, user } = loginRes.json();

  if (options.ackPolicies !== false) {
    const ackRes = await targetApp.inject({
      method: 'POST',
      url: '/v1/me/policy-acks',
      headers: headers({ authorization: `Session ${sessionToken}`, 'x-client-ip': ip }),
    });
    expect(ackRes.statusCode).toBe(200);
  }
  return { userId: user.id, token: sessionToken };
}

async function putRawUpload(userId: string, bytes: Buffer): Promise<string> {
  const uploadId = randomUUID();
  const s3 = app.get(StorageAdapter);
  await s3.put(BUCKETS.uploads, `${userId}/${uploadId}`, bytes, 'image/jpeg');
  return uploadId;
}

async function publishListing(
  userId: string,
  token: string,
  overrides: Record<string, unknown> = {},
): Promise<{ id: string; images: Array<{ id: string }> }> {
  const uploadId = await putRawUpload(userId, sampleJpeg1);
  const res = await app.inject({
    method: 'POST',
    url: '/v1/items',
    headers: headers({ authorization: `Session ${token}`, 'x-client-ip': nextIp() }),
    payload: {
      title: 'โคมไฟตั้งโต๊ะ LED สภาพดี',
      description: 'ใช้งานน้อยมาก',
      priceThb: 250,
      categoryId: 1,
      dormBuildingId: 1,
      tags: ['lamp'],
      contactLinks: { line: 'seller_contact_1' },
      uploadIds: [uploadId],
      contactVisibilityAck: true,
      ...overrides,
    },
  });
  expect(res.statusCode).toBe(201);
  return res.json();
}

beforeAll(async () => {
  [database, storage, search, sampleJpeg1, sampleJpeg2] = await Promise.all([
    startDatabase(),
    startStorage(),
    startSearch(),
    makeJpeg({ r: 220, g: 80, b: 80 }),
    makeJpeg({ r: 60, g: 140, b: 220 }),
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

describe('contact reveal and 24-hour repeat window', () => {
  it('enforces READY, REVEALED, OWNER, 24h repeat window, ended 404, Chula-only gate, and daily limit', async () => {
    const seller = await createAuthedUser(app, 'contact-seller');
    const buyer = await createAuthedUser(app, 'contact-buyer');
    const item = await publishListing(seller.userId, seller.token, {
      contactLinks: { line: 'dorm_seller_line', instagram: '@dorm.seller' },
    });

    // 1. Initial contact-state for buyer -> READY without links, Cache-Control: no-store, no log row
    const readyRes = await app.inject({
      method: 'GET',
      url: `/v1/items/${item.id}/contact-state`,
      headers: headers({ authorization: `Session ${buyer.token}`, 'x-client-ip': nextIp() }),
    });
    expect(readyRes.statusCode).toBe(200);
    expect(readyRes.headers['cache-control']).toBe('no-store');
    expect(readyRes.json()).toEqual({
      state: 'READY',
      remainingToday: RATE_LIMITS.contact.points,
    });
    expect('links' in readyRes.json()).toBe(false);

    const logsBefore = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM access_logs WHERE actor_id = $1 AND event_type = 'CONTACT_VIEWED'`,
      [buyer.userId],
    );
    expect(logsBefore.rows[0]!.count).toBe(0);

    // 2. First reveal lowers remainingToday by 1 and writes one counted CONTACT_VIEWED row
    const firstReveal = await app.inject({
      method: 'GET',
      url: `/v1/items/${item.id}/contact`,
      headers: headers({ authorization: `Session ${buyer.token}`, 'x-client-ip': nextIp() }),
    });
    expect(firstReveal.statusCode).toBe(200);
    expect(firstReveal.headers['cache-control']).toBe('no-store');
    expect(firstReveal.json()).toEqual({
      links: {
        line: 'https://line.me/ti/p/~dorm_seller_line',
        instagram: 'https://www.instagram.com/dorm.seller/',
      },
      remainingToday: RATE_LIMITS.contact.points - 1,
    });

    // 3. Second reveal and contact-state within 24h return links with remainingToday unchanged & metadata.repeat
    const repeatReveal = await app.inject({
      method: 'GET',
      url: `/v1/items/${item.id}/contact`,
      headers: headers({ authorization: `Session ${buyer.token}`, 'x-client-ip': nextIp() }),
    });
    expect(repeatReveal.statusCode).toBe(200);
    expect(repeatReveal.json().remainingToday).toBe(RATE_LIMITS.contact.points - 1);

    const revealedState = await app.inject({
      method: 'GET',
      url: `/v1/items/${item.id}/contact-state`,
      headers: headers({ authorization: `Session ${buyer.token}`, 'x-client-ip': nextIp() }),
    });
    expect(revealedState.statusCode).toBe(200);
    expect(revealedState.json()).toEqual({
      state: 'REVEALED',
      links: {
        line: 'https://line.me/ti/p/~dorm_seller_line',
        instagram: 'https://www.instagram.com/dorm.seller/',
      },
      remainingToday: RATE_LIMITS.contact.points - 1,
    });

    const repeatLogs = await owner.query<{ repeat: boolean | null }>(
      `SELECT (metadata->>'repeat')::boolean AS repeat
       FROM access_logs
       WHERE actor_id = $1 AND target_id = $2 AND event_type = 'CONTACT_VIEWED'
       ORDER BY created_at ASC, id ASC`,
      [buyer.userId, item.id],
    );
    expect(repeatLogs.rows.map((r) => r.repeat)).toEqual([null, true, true]);

    // 4. Backdate ONLY the counted row by 25h -> next reveal counts again despite recent repeat rows
    await owner.query(
      `UPDATE access_logs
       SET created_at = NOW() - INTERVAL '25 hours'
       WHERE actor_id = $1 AND target_id = $2 AND event_type = 'CONTACT_VIEWED'
         AND NOT (metadata ? 'repeat')`,
      [buyer.userId, item.id],
    );

    const stateAfter25h = await app.inject({
      method: 'GET',
      url: `/v1/items/${item.id}/contact-state`,
      headers: headers({ authorization: `Session ${buyer.token}`, 'x-client-ip': nextIp() }),
    });
    expect(stateAfter25h.json()).toEqual({
      state: 'READY',
      remainingToday: RATE_LIMITS.contact.points - 1,
    });

    const secondCountedReveal = await app.inject({
      method: 'GET',
      url: `/v1/items/${item.id}/contact`,
      headers: headers({ authorization: `Session ${buyer.token}`, 'x-client-ip': nextIp() }),
    });
    expect(secondCountedReveal.statusCode).toBe(200);
    expect(secondCountedReveal.json().remainingToday).toBe(RATE_LIMITS.contact.points - 2);

    // 5. Seller gets OWNER on contact-state and links on contact, nothing counted or logged
    const ownerState = await app.inject({
      method: 'GET',
      url: `/v1/items/${item.id}/contact-state`,
      headers: headers({ authorization: `Session ${seller.token}`, 'x-client-ip': nextIp() }),
    });
    expect(ownerState.statusCode).toBe(200);
    expect(ownerState.json()).toEqual({
      state: 'OWNER',
      links: {
        line: 'https://line.me/ti/p/~dorm_seller_line',
        instagram: 'https://www.instagram.com/dorm.seller/',
      },
    });

    const ownerReveal = await app.inject({
      method: 'GET',
      url: `/v1/items/${item.id}/contact`,
      headers: headers({ authorization: `Session ${seller.token}`, 'x-client-ip': nextIp() }),
    });
    expect(ownerReveal.statusCode).toBe(200);
    expect(ownerReveal.json()).toEqual({
      links: {
        line: 'https://line.me/ti/p/~dorm_seller_line',
        instagram: 'https://www.instagram.com/dorm.seller/',
      },
      remainingToday: RATE_LIMITS.contact.points,
    });

    const sellerLogs = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM access_logs WHERE actor_id = $1 AND event_type = 'CONTACT_VIEWED'`,
      [seller.userId],
    );
    expect(sellerLogs.rows[0]!.count).toBe(0);

    // 6. Daily limit exhaustion returns 429 RATE_LIMITED with Retry-After
    const limiters = app.get<Limiters>(LIMITERS);
    const secondItem = await publishListing(seller.userId, seller.token);
    await limiters.contact.consume(buyer.userId, RATE_LIMITS.contact.points - 2);
    const rateLimited = await app.inject({
      method: 'GET',
      url: `/v1/items/${secondItem.id}/contact`,
      headers: headers({ authorization: `Session ${buyer.token}`, 'x-client-ip': nextIp() }),
    });
    expect(rateLimited.statusCode).toBe(429);
    expect(rateLimited.json().error.code).toBe('RATE_LIMITED');
    expect(Number(rateLimited.headers['retry-after'])).toBeGreaterThan(0);

    // 7. Ended listing returns 404 without changing remainingToday
    const freshBuyer = await createAuthedUser(app, 'contact-fresh-buyer');
    await app.inject({
      method: 'POST',
      url: `/v1/items/${item.id}/end`,
      headers: headers({ authorization: `Session ${seller.token}` }),
      payload: { outcome: 'SOLD' },
    });
    const endedReveal = await app.inject({
      method: 'GET',
      url: `/v1/items/${item.id}/contact`,
      headers: headers({ authorization: `Session ${freshBuyer.token}`, 'x-client-ip': nextIp() }),
    });
    expect(endedReveal.statusCode).toBe(404);

    const stateOnSecond = await app.inject({
      method: 'GET',
      url: `/v1/items/${secondItem.id}/contact-state`,
      headers: headers({ authorization: `Session ${freshBuyer.token}`, 'x-client-ip': nextIp() }),
    });
    expect(stateOnSecond.json().remainingToday).toBe(RATE_LIMITS.contact.points);

    // 8. REVEAL_REQUIRE_CHULA=true blocks unverified buyer with 403 on reveal while returning READY on contact-state
    const unverified = await createAuthedUser(app, 'contact-non-chula', {
      claims: { email: 'outsider@gmail.com', hd: undefined },
    });
    const strictApp = await createApp(
      makeConfig(database, storage, search, {
        REVEAL_REQUIRE_CHULA: 'true',
        RUN_STARTUP_CHECKS: 'false',
      }),
    );
    try {
      const strictState = await strictApp.inject({
        method: 'GET',
        url: `/v1/items/${secondItem.id}/contact-state`,
        headers: headers({ authorization: `Session ${unverified.token}`, 'x-client-ip': nextIp() }),
      });
      expect(strictState.statusCode).toBe(200);
      expect(strictState.json().state).toBe('READY');

      const strictReveal = await strictApp.inject({
        method: 'GET',
        url: `/v1/items/${secondItem.id}/contact`,
        headers: headers({ authorization: `Session ${unverified.token}`, 'x-client-ip': nextIp() }),
      });
      expect(strictReveal.statusCode).toBe(403);
      expect(strictReveal.json().error.code).toBe('CHULA_ACCOUNT_REQUIRED');
    } finally {
      await strictApp.close();
    }

    // 9. Concurrent ContactService.reveal calls on a fresh item consume only 1 daily reveal point
    const raceBuyer = await createAuthedUser(app, 'contact-race-buyer');
    const contactService = app.get(ContactService);
    const raceResults = await Promise.all(
      Array.from({ length: 4 }, (_, i) =>
        contactService.reveal(
          {
            requestId: `reveal-race-${i}`,
            actor: {
              userId: raceBuyer.userId,
              role: 'USER',
              sessionId: randomUUID(),
              sessionCreatedAt: new Date(),
              isChulaVerified: true,
              userCreatedAt: new Date(),
            },
            client: { ip: nextIp(), ua: 'Vitest', country: 'TH' },
          },
          secondItem.id,
        ),
      ),
    );
    expect(raceResults.every((r) => r.remainingToday === RATE_LIMITS.contact.points - 1)).toBe(true);
    const raceLogs = await owner.query<{ repeat: boolean | null }>(
      `SELECT (metadata->>'repeat')::boolean AS repeat
       FROM access_logs
       WHERE actor_id = $1 AND target_id = $2 AND event_type = 'CONTACT_VIEWED'`,
      [raceBuyer.userId, secondItem.id],
    );
    expect(raceLogs.rows.filter((r) => r.repeat === null)).toHaveLength(1);
    expect(raceLogs.rows.filter((r) => r.repeat === true)).toHaveLength(3);
  });
});

describe('profile editing and concurrent avatar updates', () => {
  it('validates customName, isolates defaultContactLinks from existing listings, and preserves customName across logins', async () => {
    const user = await createAuthedUser(app, 'profile-seller');
    const liveItem = await publishListing(user.userId, user.token, {
      contactLinks: { line: 'listing_only_line' },
      saveContactsAsDefault: false,
    });

    // Rejects contact info in customName
    const badName = await app.inject({
      method: 'PATCH',
      url: '/v1/me/profile',
      headers: headers({ authorization: `Session ${user.token}` }),
      payload: { customName: 'Line nat081' },
    });
    expect(badName.statusCode).toBe(400);
    expect(badName.json().error.code).toBe('VALIDATION_FAILED');
    expect(badName.json().error.details.fields.customName).toBe('CONTACT_INFO');

    // Updates customName, defaultDormBuildingId, and defaultContactLinks
    const updated = await app.inject({
      method: 'PATCH',
      url: '/v1/me/profile',
      headers: headers({ authorization: `Session ${user.token}` }),
      payload: {
        customName: 'พี่นัท หอจำปี',
        defaultDormBuildingId: 2,
        defaultContactLinks: { instagram: '@saved.profile.ig' },
      },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toEqual({
      profile: {
        publicName: 'ณัฐ จ.',
        customName: 'พี่นัท หอจำปี',
        avatarUrl: null,
        defaultDormBuildingId: 2,
        defaultContactLinks: { instagram: 'https://www.instagram.com/saved.profile.ig/' },
        isChulaVerified: true,
      },
      liveItemIds: [liveItem.id],
    });

    // Audit log records only field names, never the contact values or custom name
    const profileLog = await owner.query<{ metadata: Record<string, unknown> }>(
      `SELECT metadata FROM access_logs WHERE actor_id = $1 AND event_type = 'PROFILE_UPDATED' ORDER BY id DESC LIMIT 1`,
      [user.userId],
    );
    expect(profileLog.rows[0]!.metadata['fields']).toEqual([
      'customName',
      'defaultDormBuildingId',
      'defaultContactLinks',
    ]);
    expect(JSON.stringify(profileLog.rows[0]!.metadata)).not.toContain('saved.profile.ig');
    expect(JSON.stringify(profileLog.rows[0]!.metadata)).not.toContain('พี่นัท');

    // Public item detail shows customName and never leaks defaultContactLinks
    const detail = await app.inject({
      method: 'GET',
      url: `/v1/items/${liveItem.id}`,
      headers: headers(),
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().sellerName).toBe('พี่นัท หอจำปี');
    expect('defaultContactLinks' in detail.json()).toBe(false);
    expect('contactLinks' in detail.json()).toBe(false);

    // Deleting defaultContactLinks leaves existing live listing's contact_links untouched
    const clearedContacts = await app.inject({
      method: 'PATCH',
      url: '/v1/me/profile',
      headers: headers({ authorization: `Session ${user.token}` }),
      payload: { defaultContactLinks: null },
    });
    expect(clearedContacts.statusCode).toBe(200);
    expect(clearedContacts.json().profile.defaultContactLinks).toBeNull();

    const itemRow = await owner.query<{ contact_links: Record<string, string> }>(
      `SELECT contact_links FROM items WHERE id = $1`,
      [liveItem.id],
    );
    expect(itemRow.rows[0]!.contact_links).toEqual({
      line: 'https://line.me/ti/p/~listing_only_line',
    });

    // Subsequent login does not overwrite custom_name
    const reLogin = await createAuthedUser(app, 'profile-seller', {
      claims: { given_name: 'ณัฐพล', family_name: 'เจริญสุข' },
    });
    const me = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: headers({ authorization: `Session ${reLogin.token}` }),
    });
    expect(me.json().profile.publicName).toBe('ณัฐพล จ.');
    expect(me.json().profile.customName).toBe('พี่นัท หอจำปี');
  });

  it('serializes two concurrent PUT /v1/me/avatar calls, purges replaced object, and supports DELETE /v1/me/avatar', async () => {
    const user = await createAuthedUser(app, 'avatar-race-user');
    const liveItem = await publishListing(user.userId, user.token);
    const [u1, u2] = await Promise.all([
      putRawUpload(user.userId, sampleJpeg1),
      putRawUpload(user.userId, sampleJpeg2),
    ]);

    const profileService = app.get(ProfileService);
    const makeCtx = (reqId: string) => ({
      requestId: reqId,
      actor: {
        userId: user.userId,
        role: 'USER' as const,
        sessionId: randomUUID(),
        sessionCreatedAt: new Date(),
        isChulaVerified: true,
        userCreatedAt: new Date(),
      },
      client: { ip: nextIp(), ua: 'Vitest', country: 'TH' },
    });

    const results = await Promise.all([
      profileService.setAvatar(makeCtx('avatar-1'), u1),
      profileService.setAvatar(makeCtx('avatar-2'), u2),
    ]);
    expect(results).toHaveLength(2);
    expect(results[0]!.liveItemIds).toEqual([liveItem.id]);

    const avatarRows = await owner.query<{
      id: string;
      object_key: string;
      purge_status: string;
    }>(`SELECT id, object_key, purge_status FROM user_avatars WHERE user_id = $1`, [user.userId]);
    expect(avatarRows.rows).toHaveLength(2);

    const active = avatarRows.rows.filter((r) => r.purge_status === 'NONE');
    const purged = avatarRows.rows.filter((r) => r.purge_status === 'PURGED');
    expect(active).toHaveLength(1);
    expect(purged).toHaveLength(1);

    // Active object exists in Garage; replaced object is already gone
    expect(await s3Exists(storage, BUCKETS.images, active[0]!.object_key)).toBe(true);
    expect(await s3Exists(storage, BUCKETS.images, purged[0]!.object_key)).toBe(false);

    // Public item detail exposes the active avatar URL
    const detail = await app.inject({
      method: 'GET',
      url: `/v1/items/${liveItem.id}`,
      headers: headers(),
    });
    expect(detail.json().sellerAvatarUrl).toBe(`http://${storage.imgHost}/${active[0]!.object_key}`);

    // DELETE /v1/me/avatar purges the remaining avatar and removes it from Garage
    const removed = await app.inject({
      method: 'DELETE',
      url: '/v1/me/avatar',
      headers: headers({ authorization: `Session ${user.token}` }),
    });
    expect(removed.statusCode).toBe(200);
    expect(removed.json().profile.avatarUrl).toBeNull();
    expect(removed.json().liveItemIds).toEqual([liveItem.id]);
    expect(await s3Exists(storage, BUCKETS.images, active[0]!.object_key)).toBe(false);
  });
});

describe('reports and concurrent auto-hide', () => {
  it('blocks self/duplicate reports, ignores ineligible reporters for threshold, and auto-hides exactly once on 3 simultaneous eligible reports', async () => {
    const seller = await createAuthedUser(app, 'report-seller');
    const item = await publishListing(seller.userId, seller.token, {
      title: 'หูฟัง Bluetooth รุ่นทดสอบการแจ้งรายงาน',
    });
    await app.get(OutboxService).processBatch();
    await waitForMeiliIdle(search);

    // Self-report rejected with 403 FORBIDDEN
    const selfReport = await app.inject({
      method: 'POST',
      url: `/v1/items/${item.id}/reports`,
      headers: headers({ authorization: `Session ${seller.token}` }),
      payload: { reason: 'SPAM' },
    });
    expect(selfReport.statusCode).toBe(403);
    expect(selfReport.json().error.code).toBe('FORBIDDEN');

    // New unverified user (< 7 days old) does not count toward auto-hide
    const newUnverified = await createAuthedUser(app, 'report-new-unverified', {
      claims: { email: 'newbie@gmail.com', hd: undefined },
    });
    const ineligibleRes = await app.inject({
      method: 'POST',
      url: `/v1/items/${item.id}/reports`,
      headers: headers({ authorization: `Session ${newUnverified.token}` }),
      payload: { reason: 'SCAM', details: 'สงสัยว่าเป็นมิจฉาชีพ' },
    });
    expect(ineligibleRes.statusCode).toBe(201);

    // Duplicate report by same user -> 409 ALREADY_REPORTED
    const dupRes = await app.inject({
      method: 'POST',
      url: `/v1/items/${item.id}/reports`,
      headers: headers({ authorization: `Session ${newUnverified.token}` }),
      payload: { reason: 'SCAM' },
    });
    expect(dupRes.statusCode).toBe(409);
    expect(dupRes.json().error.code).toBe('ALREADY_REPORTED');

    const ineligibleRow = await owner.query<{ counts_toward_autohide: boolean }>(
      `SELECT counts_toward_autohide FROM reports WHERE item_id = $1 AND reporter_id = $2`,
      [item.id, newUnverified.userId],
    );
    expect(ineligibleRow.rows[0]!.counts_toward_autohide).toBe(false);

    // Three eligible reporters (2 Chula-verified + 1 unverified account aged 10 days) report at once
    const r1 = await createAuthedUser(app, 'eligible-reporter-1');
    const r2 = await createAuthedUser(app, 'eligible-reporter-2');
    const r3 = await createAuthedUser(app, 'eligible-reporter-3', {
      claims: { email: 'veteran@gmail.com', hd: undefined },
    });
    await owner.query(`UPDATE users SET created_at = NOW() - INTERVAL '10 days' WHERE id = $1`, [
      r3.userId,
    ]);

    const reportsService = app.get(ReportsService);
    const reportResults = await Promise.all(
      [r1, r2, r3].map((reporter, i) =>
        reportsService.create(
          {
            requestId: `rep-race-${i}`,
            actor: {
              userId: reporter.userId,
              role: 'USER',
              sessionId: randomUUID(),
              sessionCreatedAt: new Date(),
              isChulaVerified: i < 2,
              userCreatedAt: new Date(),
            },
            client: { ip: nextIp(), ua: 'Vitest', country: 'TH' },
          },
          item.id,
          { reason: 'SCAM', details: `report ${i}` },
        ),
      ),
    );
    expect(reportResults).toHaveLength(3);

    // Listing is now UNDER_REVIEW, with exactly ONE LISTING_AUTO_HIDDEN row and ONE ADMIN_ALERT
    const itemStatus = await owner.query<{ status: string }>(
      `SELECT status FROM items WHERE id = $1`,
      [item.id],
    );
    expect(itemStatus.rows[0]!.status).toBe('UNDER_REVIEW');

    const autoHiddenLogs = await owner.query<{
      actor_type: string;
      actor_id: string | null;
      ip_address: string | null;
      user_agent: string | null;
      request_id: string;
    }>(
      `SELECT actor_type, actor_id, ip_address::text AS ip_address, user_agent,
              metadata->>'requestId' AS request_id
       FROM access_logs WHERE target_id = $1 AND event_type = 'LISTING_AUTO_HIDDEN'`,
      [item.id],
    );
    expect(autoHiddenLogs.rows).toHaveLength(1);
    // A system action carries no client: the reporter's IP stays on their own REPORT_SUBMITTED row.
    expect(autoHiddenLogs.rows[0]).toMatchObject({
      actor_type: 'SYSTEM',
      actor_id: null,
      ip_address: null,
      user_agent: null,
    });
    const triggeringReport = await owner.query<{ actor_id: string; ip_address: string | null }>(
      `SELECT actor_id, ip_address::text AS ip_address FROM access_logs
       WHERE target_id = $1 AND event_type = 'REPORT_SUBMITTED' AND metadata->>'requestId' = $2`,
      [item.id, autoHiddenLogs.rows[0]!.request_id],
    );
    expect(triggeringReport.rows).toHaveLength(1);
    expect([r1.userId, r2.userId, r3.userId]).toContain(triggeringReport.rows[0]!.actor_id);
    expect(triggeringReport.rows[0]!.ip_address).not.toBeNull();

    const outboxTopics = await owner.query<{ topic: string }>(
      `SELECT topic FROM outbox WHERE payload->>'itemId' = $1 AND done_at IS NULL ORDER BY topic`,
      [item.id],
    );
    expect(outboxTopics.rows.map((r) => r.topic)).toEqual([
      'ADMIN_ALERT',
      'EMAIL_LISTING_HIDDEN',
      'SEARCH_SYNC',
    ]);

    // Processing outbox removes the hidden listing from Meilisearch
    await app.get(OutboxService).processBatch();
    await waitForMeiliIdle(search);
    const browseRes = await app.inject({
      method: 'GET',
      url: '/v1/items?q=Bluetooth',
      headers: headers(),
    });
    expect(browseRes.json().items.some((i: { id: string }) => i.id === item.id)).toBe(false);

    // Seller cannot end an UNDER_REVIEW listing to wipe photos/contacts before admin review
    const sellerEndHidden = await app.inject({
      method: 'POST',
      url: `/v1/items/${item.id}/end`,
      headers: headers({ authorization: `Session ${seller.token}` }),
      payload: { outcome: 'REMOVED' },
    });
    expect(sellerEndHidden.statusCode).toBe(409);
    expect(sellerEndHidden.json().error.code).toBe('INVALID_STATE');
    const itemKey = `items/${item.id}/${item.images[0]!.id}-full.webp`;
    expect(await s3Exists(storage, BUCKETS.images, itemKey)).toBe(true);

    // Ending an ACTIVE item that has an OPEN report resolves its report as DISMISSED
    const reportedActive = await publishListing(seller.userId, seller.token, {
      title: 'สินค้าที่ถูกรายงาน 1 ครั้งแล้วผู้ขายปิดขาย',
    });
    await app.inject({
      method: 'POST',
      url: `/v1/items/${reportedActive.id}/reports`,
      headers: headers({ authorization: `Session ${r1.token}` }),
      payload: { reason: 'SPAM' },
    });
    const endActive = await app.inject({
      method: 'POST',
      url: `/v1/items/${reportedActive.id}/end`,
      headers: headers({ authorization: `Session ${seller.token}` }),
      payload: { outcome: 'SOLD' },
    });
    expect(endActive.statusCode).toBe(200);
    const resolvedReport = await owner.query<{ status: string; resolved_by: string | null }>(
      `SELECT status, resolved_by FROM reports WHERE item_id = $1`,
      [reportedActive.id],
    );
    expect(resolvedReport.rows[0]).toEqual({ status: 'DISMISSED', resolved_by: null });
  });
});

describe('data export, account erasure, and audit log immutability', () => {
  it('exports all personal data with attachment headers, policy exemption, audit log, and daily limit', async () => {
    const user = await createAuthedUser(app, 'export-user', { ackPolicies: false });
    const dataExport = async () =>
      (
        await app.inject({
          method: 'GET',
          url: '/v1/me',
          headers: headers({ authorization: `Session ${user.token}` }),
        })
      ).json().dataExport;

    // GET /me reports the allowance before any download
    expect(await dataExport()).toEqual({ left: 3, max: 3, retryAfterSec: null });

    // Works before policy ack (@PolicyExempt)
    const exp1 = await app.inject({
      method: 'GET',
      url: '/v1/me/export',
      headers: headers({ authorization: `Session ${user.token}`, 'x-client-ip': nextIp() }),
    });
    expect(exp1.statusCode).toBe(200);
    expect(exp1.headers['cache-control']).toBe('no-store');
    expect(String(exp1.headers['content-disposition'])).toMatch(
      /^attachment; filename="talad-hor-data-\d{4}-\d{2}-\d{2}\.json"$/,
    );

    const payload = exp1.json();
    expect(payload.profile).toMatchObject({
      email: 'export-user@student.chula.ac.th',
      displayName: 'ณัฐ เจริญสุข',
      publicName: 'ณัฐ จ.',
      isChulaVerified: true,
    });
    expect(Array.isArray(payload.listings)).toBe(true);
    expect(payload.sessions.length).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(payload.acknowledgementsAndConsents)).toBe(true);
    expect(Array.isArray(payload.reportsFiled)).toBe(true);
    expect(Array.isArray(payload.accessLog)).toBe(true);

    const expLog = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM access_logs WHERE actor_id = $1 AND event_type = 'ACCOUNT_DATA_EXPORTED'`,
      [user.userId],
    );
    expect(expLog.rows[0]!.count).toBe(1);
    expect(await dataExport()).toEqual({ left: 2, max: 3, retryAfterSec: null });

    // 2nd and 3rd succeed; 4th hits 429 RATE_LIMITED with Retry-After
    for (let i = 0; i < 2; i++) {
      const ok = await app.inject({
        method: 'GET',
        url: '/v1/me/export',
        headers: headers({ authorization: `Session ${user.token}` }),
      });
      expect(ok.statusCode).toBe(200);
    }
    const usedUp = await dataExport();
    expect(usedUp.left).toBe(0);
    expect(usedUp.retryAfterSec).toBeGreaterThan(0);
    const fourth = await app.inject({
      method: 'GET',
      url: '/v1/me/export',
      headers: headers({ authorization: `Session ${user.token}` }),
    });
    expect(fourth.statusCode).toBe(429);
    expect(fourth.json().error.code).toBe('RATE_LIMITED');
    expect(Number(fourth.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('requires recent login + confirmation for DELETE /v1/me, scrubs PII, purges unheld media, preserves legal holds & access logs', async () => {
    const user = await createAuthedUser(app, 'erasure-target');

    // Set custom profile, avatar, saved contacts, one normal live item, and one legal-held live item
    await app.inject({
      method: 'PATCH',
      url: '/v1/me/profile',
      headers: headers({ authorization: `Session ${user.token}` }),
      payload: {
        customName: 'น้องลบแอค',
        defaultDormBuildingId: 1,
        defaultContactLinks: { line: 'erase_me_line' },
      },
    });
    const avatarUpload = await putRawUpload(user.userId, sampleJpeg1);
    const avatarRes = await app.inject({
      method: 'PUT',
      url: '/v1/me/avatar',
      headers: headers({ authorization: `Session ${user.token}` }),
      payload: { uploadId: avatarUpload },
    });
    expect(avatarRes.statusCode).toBe(200);
    const avatarKey = (
      await owner.query<{ object_key: string }>(
        `SELECT object_key FROM user_avatars WHERE user_id = $1 AND purge_status = 'NONE'`,
        [user.userId],
      )
    ).rows[0]!.object_key;

    const normalItem = await publishListing(user.userId, user.token, {
      title: 'หนังสือเรียนแคลคูลัส (ลบพร้อมบัญชี)',
      contactLinks: { line: 'normal_item_contact' },
    });
    const heldItem = await publishListing(user.userId, user.token, {
      title: 'สินค้าติด Legal Hold',
      contactLinks: { line: 'held_item_contact' },
    });
    await owner.query(
      `UPDATE items SET legal_hold = TRUE, legal_hold_reason = 'SCAM_EVIDENCE', legal_hold_since = NOW() WHERE id = $1`,
      [heldItem.id],
    );
    await app.get(OutboxService).processBatch();
    await waitForMeiliIdle(search);

    const normalFullKey = `items/${normalItem.id}/${normalItem.images[0]!.id}-full.webp`;
    const heldFullKey = `items/${heldItem.id}/${heldItem.images[0]!.id}-full.webp`;
    expect(await s3Exists(storage, BUCKETS.images, normalFullKey)).toBe(true);
    expect(await s3Exists(storage, BUCKETS.images, heldFullKey)).toBe(true);
    expect(await s3Exists(storage, BUCKETS.images, avatarKey)).toBe(true);

    // Wrong confirmation -> 400 VALIDATION_FAILED
    const badConfirm = await app.inject({
      method: 'DELETE',
      url: '/v1/me',
      headers: headers({ authorization: `Session ${user.token}` }),
      payload: { confirm: 'delete' },
    });
    expect(badConfirm.statusCode).toBe(400);
    expect(badConfirm.json().error.code).toBe('VALIDATION_FAILED');

    // Backdate session to 20 minutes ago -> 403 REAUTH_REQUIRED
    await owner.query(
      `UPDATE sessions SET created_at = NOW() - INTERVAL '20 minutes' WHERE user_id = $1`,
      [user.userId],
    );
    const staleDelete = await app.inject({
      method: 'DELETE',
      url: '/v1/me',
      headers: headers({ authorization: `Session ${user.token}` }),
      payload: { confirm: 'DELETE MY ACCOUNT' },
    });
    expect(staleDelete.statusCode).toBe(403);
    expect(staleDelete.json().error.code).toBe('REAUTH_REQUIRED');

    // Re-authenticate with the SAME Google account -> swaps session -> DELETE /v1/me succeeds
    const reauthRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/google',
      headers: headers({ authorization: `Session ${user.token}`, 'x-client-ip': nextIp() }),
      payload: {
        idToken: JSON.stringify({
          sub: 'erasure-target',
          email: 'erasure-target@student.chula.ac.th',
          email_verified: true,
          name: 'ณัฐ เจริญสุข',
          given_name: 'ณัฐ',
          family_name: 'เจริญสุข',
          hd: 'student.chula.ac.th',
          nonce: 'reauth-erase-nonce',
        }),
        nonce: 'reauth-erase-nonce',
        reauth: true,
      },
    });
    expect(reauthRes.statusCode).toBe(200);
    const freshToken: string = reauthRes.json().sessionToken;

    const deleted = await app.inject({
      method: 'DELETE',
      url: '/v1/me',
      headers: headers({ authorization: `Session ${freshToken}`, 'x-client-ip': nextIp() }),
      payload: { confirm: 'DELETE MY ACCOUNT' },
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json().removedItemIds.sort()).toEqual([normalItem.id, heldItem.id].sort());

    // Old & fresh session are both revoked -> 401
    const afterMe = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: headers({ authorization: `Session ${freshToken}` }),
    });
    expect(afterMe.statusCode).toBe(401);

    // Users row PII columns are all NULL and status is DELETED
    const userRow = await owner.query<{
      google_id: string | null;
      email: string | null;
      display_name: string | null;
      public_name: string | null;
      custom_name: string | null;
      default_dorm_building_id: number | null;
      default_contact_links: unknown;
      avatar_url: string | null;
      status: string;
      deleted_at: Date | null;
    }>(
      `SELECT google_id, email, display_name, public_name, custom_name,
              default_dorm_building_id, default_contact_links, avatar_url, status, deleted_at
       FROM users WHERE id = $1`,
      [user.userId],
    );
    expect(userRow.rows[0]).toMatchObject({
      google_id: null,
      email: null,
      display_name: null,
      public_name: null,
      custom_name: null,
      default_dorm_building_id: null,
      default_contact_links: null,
      avatar_url: null,
      status: 'DELETED',
    });
    expect(userRow.rows[0]!.deleted_at).toBeInstanceOf(Date);

    // Normal listing contacts cleared & images purged; legal-held listing keeps contacts & image
    const itemsAfter = await owner.query<{
      id: string;
      status: string;
      contact_links: unknown;
    }>(`SELECT id, status, contact_links FROM items WHERE id = ANY($1::uuid[])`, [
      [normalItem.id, heldItem.id],
    ]);
    const byId = new Map(itemsAfter.rows.map((r) => [r.id, r]));
    expect(byId.get(normalItem.id)).toMatchObject({ status: 'REMOVED', contact_links: null });
    expect(byId.get(heldItem.id)).toMatchObject({
      status: 'REMOVED',
      contact_links: { line: 'https://line.me/ti/p/~held_item_contact' },
    });

    expect(await s3Exists(storage, BUCKETS.images, normalFullKey)).toBe(false);
    expect(await s3Exists(storage, BUCKETS.images, avatarKey)).toBe(false);
    expect(await s3Exists(storage, BUCKETS.images, heldFullKey)).toBe(true);

    // No NONE user_avatars remain
    const liveAvatars = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM user_avatars WHERE user_id = $1 AND purge_status = 'NONE'`,
      [user.userId],
    );
    expect(liveAvatars.rows[0]!.count).toBe(0);

    // Erasure snapshot exists & consent IP addresses are nulled
    const erasureRow = await owner.query<{ google_id: string | null; email: string | null }>(
      `SELECT google_id, email FROM erasures WHERE user_id = $1`,
      [user.userId],
    );
    expect(erasureRow.rows[0]).toEqual({
      google_id: 'erasure-target',
      email: 'erasure-target@student.chula.ac.th',
    });

    const nonNullConsentIps = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM user_consents WHERE user_id = $1 AND ip_address IS NOT NULL`,
      [user.userId],
    );
    expect(nonNullConsentIps.rows[0]!.count).toBe(0);

    // Access logs stay intact including ACCOUNT_DELETED
    const deletedLog = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM access_logs WHERE actor_id = $1 AND event_type = 'ACCOUNT_DELETED'`,
      [user.userId],
    );
    expect(deletedLog.rows[0]!.count).toBe(1);

    // Outbox removes erased user's listings from Meilisearch
    await app.get(OutboxService).processBatch();
    await waitForMeiliIdle(search);
    const searchAfter = await app.inject({
      method: 'GET',
      url: '/v1/items?q=แคลคูลัส',
      headers: headers(),
    });
    expect(searchAfter.json().items.some((i: { id: string }) => i.id === normalItem.id)).toBe(
      false,
    );
  });

  it('prevents app_api from updating or deleting immutable access_logs rows', async () => {
    const apiClient = new pg.Client({ connectionString: database.apiUrl });
    await apiClient.connect();
    try {
      await expect(
        apiClient.query(`UPDATE access_logs SET event_type = 'TAMPERED'`),
      ).rejects.toThrow(/permission denied/i);
      await expect(apiClient.query(`DELETE FROM access_logs`)).rejects.toThrow(
        /permission denied/i,
      );
    } finally {
      await apiClient.end();
    }
  });

  it('serializes concurrent account erasures and prevents racing avatar writes onto DELETED users', async () => {
    const user = await createAuthedUser(app, 'concurrent-erase-user');
    const avUpload = await putRawUpload(user.userId, sampleJpeg1);
    const erasureService = app.get(ErasureService);
    const profileService = app.get(ProfileService);

    const makeCtx = (reqId: string) => ({
      requestId: reqId,
      actor: {
        userId: user.userId,
        role: 'USER' as const,
        sessionId: randomUUID(),
        sessionCreatedAt: new Date(),
        isChulaVerified: true,
        userCreatedAt: new Date(),
      },
      client: { ip: nextIp(), ua: 'Vitest', country: 'TH' },
    });

    const [erase1, erase2, avatarRace] = await Promise.allSettled([
      erasureService.eraseMyAccount(makeCtx('erase-1')),
      erasureService.eraseMyAccount(makeCtx('erase-2')),
      profileService.setAvatar(makeCtx('erase-avatar'), avUpload),
    ]);

    expect([erase1, erase2].filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const eraseRejected = [erase1, erase2].find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(eraseRejected.reason).toBeInstanceOf(AppError);
    expect((eraseRejected.reason as AppError).code).toBe('UNAUTHENTICATED');

    if (avatarRace.status === 'rejected') {
      expect(avatarRace.reason).toBeInstanceOf(AppError);
      expect((avatarRace.reason as AppError).code).toBe('UNAUTHENTICATED');
    }

    const userAfter = await owner.query<{ status: string }>(`SELECT status FROM users WHERE id = $1`, [
      user.userId,
    ]);
    expect(userAfter.rows[0]!.status).toBe('DELETED');

    const activeAvatars = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM user_avatars WHERE user_id = $1 AND purge_status = 'NONE'`,
      [user.userId],
    );
    expect(activeAvatars.rows[0]!.count).toBe(0);
  });
});

describe('sales history', () => {
  it('keeps title, price and sold date of sold listings for the seller only, lets them delete entries, and clears on erasure', async () => {
    const seller = await createAuthedUser(app, 'sales-history-seller');
    const stranger = await createAuthedUser(app, 'sales-history-stranger');
    const auth = (token: string) => headers({ authorization: `Session ${token}` });
    const sales = async (token: string) =>
      (await app.inject({ method: 'GET', url: '/v1/me/sales', headers: auth(token) })).json().sales;

    const sold = await publishListing(seller.userId, seller.token, { title: 'พัดลมตั้งพื้น 16 นิ้ว', priceThb: 350 });
    const removed = await publishListing(seller.userId, seller.token, { title: 'ราวตากผ้าสแตนเลส' });
    for (const [id, outcome] of [[sold.id, 'SOLD'], [removed.id, 'REMOVED']] as const) {
      const res = await app.inject({
        method: 'POST',
        url: `/v1/items/${id}/end`,
        headers: auth(seller.token),
        payload: { outcome },
      });
      expect(res.statusCode).toBe(200);
    }

    // Only the sold one, with only its title, price and sold date
    const list = await sales(seller.token);
    expect(list).toHaveLength(1);
    expect(Object.keys(list[0]).sort()).toEqual(['id', 'priceThb', 'soldAt', 'title']);
    expect(list[0]).toMatchObject({ id: sold.id, title: 'พัดลมตั้งพื้น 16 นิ้ว', priceThb: 350 });
    expect(Date.parse(list[0].soldAt)).toBeGreaterThan(Date.now() - 60_000);
    expect(await sales(stranger.token)).toEqual([]);

    // Survives the nightly 90-day deletion of the item row
    await owner.query(`DELETE FROM items WHERE id = $1`, [sold.id]);
    expect((await sales(seller.token)).map((s: { id: string }) => s.id)).toEqual([sold.id]);

    // In the data download
    const exported = await app.inject({ method: 'GET', url: '/v1/me/export', headers: auth(seller.token) });
    expect(exported.json().salesHistory).toEqual([
      { title: 'พัดลมตั้งพื้น 16 นิ้ว', priceThb: 350, soldAt: list[0].soldAt },
    ]);

    // Someone else can't delete it; the seller can, once
    const foreign = await app.inject({ method: 'DELETE', url: `/v1/me/sales/${sold.id}`, headers: auth(stranger.token) });
    expect(foreign.statusCode).toBe(404);
    const del = await app.inject({ method: 'DELETE', url: `/v1/me/sales/${sold.id}`, headers: auth(seller.token) });
    expect(del.statusCode).toBe(204);
    expect(await sales(seller.token)).toEqual([]);
    const again = await app.inject({ method: 'DELETE', url: `/v1/me/sales/${sold.id}`, headers: auth(seller.token) });
    expect(again.statusCode).toBe(404);

    // Erasure clears whatever is left
    const another = await publishListing(seller.userId, seller.token, { title: 'หนังสือแคลคูลัส 1' });
    await app.inject({
      method: 'POST',
      url: `/v1/items/${another.id}/end`,
      headers: auth(seller.token),
      payload: { outcome: 'SOLD' },
    });
    expect(await sales(seller.token)).toHaveLength(1);
    const erased = await app.inject({
      method: 'DELETE',
      url: '/v1/me',
      headers: auth(seller.token),
      payload: { confirm: 'DELETE MY ACCOUNT' },
    });
    expect(erased.statusCode).toBe(200);
    const left = await owner.query(`SELECT 1 FROM sales_history WHERE seller_id = $1`, [seller.userId]);
    expect(left.rowCount).toBe(0);
  });
});
