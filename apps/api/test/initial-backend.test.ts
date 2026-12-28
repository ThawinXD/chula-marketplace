import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { GetBucketCorsCommand, GetBucketLifecycleConfigurationCommand } from '@aws-sdk/client-s3';
import { startDatabase, type TestDatabase } from '@chula-marketplace/db/testing';
import { LIMITS, RATE_LIMITS } from '@chula-marketplace/shared';
import { startSearch, type TestSearch } from '@chula-marketplace/search/testing';
import { BUCKETS } from '@chula-marketplace/storage';
import { startStorage, type TestStorage } from '@chula-marketplace/storage/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

const TOKEN_PRIMARY = 'internal-token-primary-test';
const TOKEN_ROTATED = 'internal-token-secondary-test';

/** Deterministic fake Google verifier: treats idToken as JSON-encoded claims (or "invalid"). */
class FakeGoogleAuthAdapter {
  async verifyIdToken(idToken: string): Promise<VerifiedGoogleClaims | null> {
    if (idToken === 'invalid') return null;
    try {
      return JSON.parse(idToken) as VerifiedGoogleClaims;
    } catch {
      return null;
    }
  }
}

function makeTestConfig(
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
    INTERNAL_API_TOKENS: `${TOKEN_PRIMARY},${TOKEN_ROTATED}`,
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

async function createTestApp(config: Config): Promise<NestFastifyApplication> {
  const pinoLogger = createPinoLogger('silent');
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(CONFIG)
    .useValue(config)
    .overrideProvider(GoogleAuthAdapter)
    .useValue(new FakeGoogleAuthAdapter())
    .compile();

  const app = moduleRef.createNestApplication<NestFastifyApplication>(
    createFastifyAdapter(pinoLogger),
    { logger: new NestPinoLogger(pinoLogger) },
  );
  configureApp(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

let database: TestDatabase;
let storage: TestStorage;
let search: TestSearch;
let owner: pg.Client;
let app: NestFastifyApplication;

beforeAll(async () => {
  [database, storage, search] = await Promise.all([
    startDatabase(),
    startStorage(),
    startSearch(),
  ]);
  owner = await database.connect();
  app = await createTestApp(makeTestConfig(database, storage, search));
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

const internalHeaders = (extra: Record<string, string> = {}) => ({
  'x-internal-token': TOKEN_PRIMARY,
  ...extra,
});

describe('startup checks and HTTP pipeline', () => {
  it('applies Garage lifecycle and CORS rules on startup', async () => {
    const s3 = storage.s3();
    try {
      const lifecycle = await s3.send(
        new GetBucketLifecycleConfigurationCommand({ Bucket: BUCKETS.uploads }),
      );
      expect(lifecycle.Rules?.[0]?.Expiration?.Days).toBe(1);

      const cors = await s3.send(new GetBucketCorsCommand({ Bucket: BUCKETS.uploads }));
      expect(cors.CORSRules?.[0]?.AllowedOrigins).toEqual(['http://localhost:3000']);
      expect(cors.CORSRules?.[0]?.AllowedMethods).toEqual(['POST']);
    } finally {
      s3.destroy();
    }
  });

  it('rejects missing or wrong X-Internal-Token with 401 INTERNAL_AUTH_FAILED and echoes X-Request-Id', async () => {
    const reqId = randomUUID();
    const missing = await app.inject({
      method: 'GET',
      url: '/v1/meta',
      headers: { 'x-request-id': reqId },
    });
    expect(missing.statusCode).toBe(401);
    expect(missing.headers['x-request-id']).toBe(reqId);
    expect(missing.json()).toEqual({
      error: { code: 'INTERNAL_AUTH_FAILED', message: 'Internal authentication failed' },
    });

    const wrong = await app.inject({
      method: 'GET',
      url: '/v1/meta',
      headers: { 'x-internal-token': 'wrong-token', 'x-request-id': 'not-a-uuid' },
    });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it('accepts rotated secondary internal token and maps unknown routes to 404 NOT_FOUND', async () => {
    const ok = await app.inject({
      method: 'GET',
      url: '/v1/meta',
      headers: { 'x-internal-token': TOKEN_ROTATED },
    });
    expect(ok.statusCode).toBe(200);

    const notFound = await app.inject({
      method: 'GET',
      url: '/v1/does-not-exist',
      headers: internalHeaders(),
    });
    expect(notFound.statusCode).toBe(404);
    expect(notFound.json()).toEqual({
      error: { code: 'NOT_FOUND', message: 'Not found' },
    });
  });

  it('maps malformed JSON bodies to 400 VALIDATION_FAILED without leaking internal details', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/google',
      headers: internalHeaders({ 'content-type': 'application/json' }),
      payload: '{bad json',
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
  });

  it('maps oversized JSON bodies to 413 VALIDATION_FAILED instead of 500 INTERNAL', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/google',
      headers: internalHeaders({ 'content-type': 'application/json' }),
      payload: JSON.stringify({ idToken: 'x'.repeat(1_200_000) }),
    });
    expect(res.statusCode).toBe(413);
    expect(res.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
  });
});

describe('public endpoints: health, meta, and current announcement', () => {
  it('GET /v1/health reports ok across Postgres, Garage, and Meilisearch', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/health',
      headers: internalHeaders(),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      status: 'ok',
      db: 'ok',
      storage: 'ok',
      search: 'ok',
      outboxBacklog: 0,
      oldestOutboxAgeSeconds: 0,
      pendingPurges: 0,
      stuckPurges: 0,
    });
    expect(typeof res.json().diskUsedPercent).toBe('number');
  });

  it('GET /v1/meta returns seeded categories, dorm buildings, runtime maxActiveListings, and policy versions', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/meta',
      headers: internalHeaders(),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.categories).toHaveLength(11);
    expect(body.dormBuildings).toHaveLength(6);
    expect(body.categories[0]).toMatchObject({
      slug: 'electronics',
      nameTh: 'อิเล็กทรอนิกส์',
      shortNameTh: 'อิเล็กทรอนิกส์',
      nameEn: 'Electronics',
    });
    expect(body.dormBuildings[1]).toMatchObject({
      slug: 'champa',
      nameTh: 'ตึกจำปา',
      shortNameTh: 'จำปา',
    });
    expect(body.limits.maxActiveListings).toBe(5);
    expect(body.limits.imagesPerListing).toEqual({ min: 1, max: 3 });
    expect(body.limits.maxUnpublishedUploads).toBe(6);
    expect(body.policyVersions).toEqual({ tos: '2026-12', privacy: '2026-12' });
  });

  it('GET /v1/announcements/current returns JSON null when none is live and the active banner when live', async () => {
    const empty = await app.inject({
      method: 'GET',
      url: '/v1/announcements/current',
      headers: internalHeaders(),
    });
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toBeNull();

    const adminId = randomUUID();
    const { rows } = await owner.query<{ id: string }>(
      `INSERT INTO announcements (message, link_url, tone, dismissible, starts_at, ends_at, created_by)
       VALUES ('ย้ายหอสัปดาห์นี้ระวังมิจฉาชีพ', '/legal/terms', 'INFO', TRUE,
               NOW() - INTERVAL '1 hour', NOW() + INTERVAL '2 days', $1)
       RETURNING id`,
      [adminId],
    );

    const live = await app.inject({
      method: 'GET',
      url: '/v1/announcements/current',
      headers: internalHeaders(),
    });
    expect(live.statusCode).toBe(200);
    expect(live.json()).toMatchObject({
      id: rows[0]!.id,
      message: 'ย้ายหอสัปดาห์นี้ระวังมิจฉาชีพ',
      linkUrl: '/legal/terms',
      tone: 'INFO',
      dismissible: true,
    });

    await owner.query(`DELETE FROM announcements WHERE id = $1`, [rows[0]!.id]);
  });

  it('GET /v1/meta/search-suggestions builds suggestions from live listings only, ranked by sellers', async () => {
    const sellers: string[] = [];
    for (const name of ['sugg-a', 'sugg-b', 'sugg-c', 'sugg-d']) {
      const { rows } = await owner.query<{ id: string }>(
        `INSERT INTO users (google_id, email) VALUES ($1, $2) RETURNING id`,
        [`google-${name}`, `${name}@student.chula.ac.th`],
      );
      sellers.push(rows[0]!.id);
    }
    const [a, b, c, d] = sellers as [string, string, string, string];

    type Phase = 'live' | 'expired' | 'sold' | 'review';
    const addItem = async (sellerId: string, title: string, phase: Phase, tags: string[] = []) => {
      const id = randomUUID();
      const status = { live: 'ACTIVE', expired: 'ACTIVE', sold: 'SOLD', review: 'UNDER_REVIEW' }[phase];
      const expiresAt = phase === 'expired' ? `NOW() - INTERVAL '1 hour'` : `NOW() + INTERVAL '10 days'`;
      const ended = phase === 'sold';
      await owner.query(
        `INSERT INTO items (id, seller_id, category_id, title, price_thb, status, contact_links, expires_at, ended_at)
         VALUES ($1, $2, 1, $3, 100, $4, $5, ${expiresAt}, ${ended ? 'NOW()' : 'NULL'})`,
        [id, sellerId, title, status, ended ? null : '{"line":"https://line.me/ti/p/~sugg"}'],
      );
      for (const tag of tags) {
        await owner.query(`INSERT INTO tags (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`, [tag]);
        await owner.query(
          `INSERT INTO item_tags (item_id, tag_id) SELECT $1, id FROM tags WHERE name = $2`,
          [id, tag],
        );
      }
    };

    // "ตู้เย็น": seller A twice (counts once) and seller B.
    await addItem(a, 'ตู้เย็นมินิ Hatari', 'live', ['เครื่องใช้ไฟฟ้า', '@sugg_line', 'หอพัก']);
    await addItem(a, 'ตู้เย็น Sharp', 'live');
    await addItem(b, 'ขาย ตู้เย็น มือสอง', 'live', ['เครื่องใช้ไฟฟ้า', '@sugg_line']);
    // "sharp" has one live seller; the others are expired, sold or under review.
    await addItem(c, 'Sharp rice cooker', 'expired', ['หอพัก']);
    await addItem(d, 'Sharp desk fan', 'sold');
    await addItem(b, 'Sharp blender', 'review');
    // "microwave": a word for B, C and D, and a tag for B and C.
    await addItem(b, 'Microwave oven', 'live', ['microwave']);
    await addItem(c, 'microwave', 'live', ['microwave']);
    await addItem(d, 'microwave 20L', 'live');

    try {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/meta/search-suggestions',
        headers: internalHeaders(),
      });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { suggestions: Array<Record<string, unknown>> };
      expect(Object.keys(body)).toEqual(['suggestions']);
      const { suggestions } = body;
      for (const s of suggestions) {
        expect(Object.keys(s).sort()).toEqual(['kind', 'sellers', 'text']);
        expect(s['sellers']).toBeGreaterThanOrEqual(LIMITS.searchSuggestionMinSellers);
      }
      const texts = suggestions.map((s) => s['text']);
      expect(new Set(texts).size).toBe(texts.length);

      expect(suggestions[0]).toEqual({ text: 'microwave', kind: 'tag', sellers: 3 });
      expect(suggestions).toContainEqual({ text: 'ตู้เย็น', kind: 'word', sellers: 2 });
      expect(suggestions).toContainEqual({ text: 'เครื่องใช้ไฟฟ้า', kind: 'tag', sellers: 2 });
      // Only on ended, expired or under-review listings, or an inner piece of a word.
      for (const absent of ['มินิ', 'rice', 'cooker', 'blender', 'fan']) {
        expect(texts).not.toContain(absent);
      }
      // One live seller: offered only while the minimum is 1.
      for (const single of ['sharp', 'hatari', 'หอพัก', 'oven']) {
        if (LIMITS.searchSuggestionMinSellers <= 1) expect(texts).toContain(single);
        else expect(texts).not.toContain(single);
      }
      // Tags that look like handles are never offered.
      expect(texts.some((t) => String(t).includes('sugg'))).toBe(false);
      expect(res.body).not.toContain(a);
      expect(res.body).not.toContain(b);

      const noToken = await app.inject({ method: 'GET', url: '/v1/meta/search-suggestions' });
      expect(noToken.statusCode).toBe(401);
    } finally {
      await owner.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [sellers]);
    }
  });
});

describe('Google auth, policy gate, sessions, reauth, and rate limiting', () => {
  const login = (
    claims: VerifiedGoogleClaims | 'invalid',
    nonce: string,
    opts: {
      reauth?: boolean;
      sessionToken?: string;
      ip?: string;
      ua?: string;
      country?: string;
    } = {},
  ) =>
    app.inject({
      method: 'POST',
      url: '/v1/auth/google',
      headers: internalHeaders({
        ...(opts.sessionToken ? { authorization: `Session ${opts.sessionToken}` } : {}),
        ...(opts.ip ? { 'x-client-ip': opts.ip } : {}),
        ...(opts.ua ? { 'x-client-ua': opts.ua } : {}),
        ...(opts.country ? { 'x-client-country': opts.country } : {}),
      }),
      payload: {
        idToken: claims === 'invalid' ? 'invalid' : JSON.stringify(claims),
        nonce,
        ...(opts.reauth ? { reauth: true } : {}),
      },
    });

  it('rejects invalid token, unverified email, and mismatched nonce with 401 UNAUTHENTICATED', async () => {
    const r1 = await login('invalid', 'n1', { ip: '198.51.100.1' });
    expect(r1.statusCode).toBe(401);
    expect(r1.json().error.code).toBe('UNAUTHENTICATED');

    const r2 = await login(
      { sub: 'g-unverified', email: 'a@example.com', email_verified: false, nonce: 'n2' },
      'n2',
      { ip: '198.51.100.2' },
    );
    expect(r2.statusCode).toBe(401);

    const r3 = await login(
      { sub: 'g-nonce', email: 'a@example.com', email_verified: true, nonce: 'different' },
      'expected',
      { ip: '198.51.100.3' },
    );
    expect(r3.statusCode).toBe(401);
  });

  it('runs the full login -> policy gate -> ack -> me -> sessions -> logout lifecycle', async () => {
    const claims: VerifiedGoogleClaims = {
      sub: 'google-chula-1',
      email: '6530000121@student.chula.ac.th',
      email_verified: true,
      name: 'ณัฐ เจริญสุข',
      given_name: 'ณัฐ',
      family_name: 'เจริญสุข',
      picture: 'https://lh3.googleusercontent.com/example',
      hd: 'student.chula.ac.th',
      nonce: 'nonce-1',
    };

    const res = await login(claims, 'nonce-1', {
      ip: '203.0.113.10',
      ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1',
      country: 'TH',
    });
    expect(res.statusCode).toBe(200);
    const first = res.json();
    expect(first.sessionToken).toBeTypeOf('string');
    expect(first.user.isChulaVerified).toBe(true);
    expect(first.needsPolicyAck).toBe(true);

    // Policy-exempt GET /v1/me succeeds before acknowledgement
    const meBefore = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: internalHeaders({ authorization: `Session ${first.sessionToken}` }),
    });
    expect(meBefore.statusCode).toBe(200);
    expect(meBefore.json()).toMatchObject({
      id: first.user.id,
      role: 'USER',
      profile: {
        publicName: 'ณัฐ จ.',
        customName: null,
        avatarUrl: null,
        defaultDormBuildingId: null,
        defaultContactLinks: null,
        isChulaVerified: true,
      },
      quota: { live: 0, max: 5 },
      dataExport: { left: 3, max: 3, retryAfterSec: null },
      needsPolicyAck: true,
      ackedPolicyVersions: { tos: null, privacy: null },
    });

    // Non-exempt route is blocked until policies are acknowledged
    const blocked = await app.inject({
      method: 'GET',
      url: '/v1/me/sessions',
      headers: internalHeaders({ authorization: `Session ${first.sessionToken}` }),
    });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json().error.code).toBe('POLICY_ACK_REQUIRED');

    // Acknowledge policies
    const ack = await app.inject({
      method: 'POST',
      url: '/v1/me/policy-acks',
      headers: internalHeaders({
        authorization: `Session ${first.sessionToken}`,
        'x-client-ip': '203.0.113.10',
      }),
    });
    expect(ack.statusCode).toBe(200);
    expect(ack.json()).toEqual({ ackedPolicyVersions: { tos: '2026-12', privacy: '2026-12' } });

    // Custom nickname set by user must survive a subsequent login
    await owner.query(`UPDATE users SET custom_name = 'พี่ณัฐ' WHERE id = $1`, [first.user.id]);

    // Second login from another device (foreign country + new UA triggers SUSPICIOUS_SESSION)
    const secondRes = await login({ ...claims, nonce: 'nonce-2' }, 'nonce-2', {
      ip: '198.51.100.42',
      ua: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0.0.0 Safari/537.36',
      country: 'US',
    });
    expect(secondRes.statusCode).toBe(200);
    const second = secondRes.json();
    expect(second.needsPolicyAck).toBe(false);

    const meAfter = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: internalHeaders({ authorization: `Session ${second.sessionToken}` }),
    });
    expect(meAfter.json().profile.customName).toBe('พี่ณัฐ');
    expect(meAfter.json().needsPolicyAck).toBe(false);

    const suspiciousLogs = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM access_logs
       WHERE actor_id = $1 AND event_type = 'SUSPICIOUS_SESSION'`,
      [first.user.id],
    );
    expect(suspiciousLogs.rows[0]!.count).toBe(1);

    // List sessions: 2 active sessions, with second marked current
    const sessionsRes = await app.inject({
      method: 'GET',
      url: '/v1/me/sessions',
      headers: internalHeaders({ authorization: `Session ${second.sessionToken}` }),
    });
    expect(sessionsRes.statusCode).toBe(200);
    const { sessions } = sessionsRes.json() as { sessions: Array<{ id: string; isCurrent: boolean }> };
    expect(sessions).toHaveLength(2);
    expect(sessions.filter((s) => s.isCurrent)).toHaveLength(1);

    // Non-UUID session ID fails validation with 400
    const badId = await app.inject({
      method: 'DELETE',
      url: '/v1/me/sessions/not-a-uuid',
      headers: internalHeaders({ authorization: `Session ${second.sessionToken}` }),
    });
    expect(badId.statusCode).toBe(400);
    expect(badId.json().error.code).toBe('VALIDATION_FAILED');

    // Revoke all other sessions
    const revokeOthers = await app.inject({
      method: 'DELETE',
      url: '/v1/me/sessions',
      headers: internalHeaders({ authorization: `Session ${second.sessionToken}` }),
    });
    expect(revokeOthers.statusCode).toBe(204);

    // First session is now rejected
    const oldSessionCheck = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: internalHeaders({ authorization: `Session ${first.sessionToken}` }),
    });
    expect(oldSessionCheck.statusCode).toBe(401);

    // Logout revokes the current session
    const logoutRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/logout',
      headers: internalHeaders({ authorization: `Session ${second.sessionToken}` }),
    });
    expect(logoutRes.statusCode).toBe(204);

    const afterLogout = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: internalHeaders({ authorization: `Session ${second.sessionToken}` }),
    });
    expect(afterLogout.statusCode).toBe(401);
  });

  it('handles reauth account mismatch without modifying state, and replaces session on matching account', async () => {
    const userA: VerifiedGoogleClaims = {
      sub: 'google-reauth-a',
      email: 'reauth-a@gmail.com',
      email_verified: true,
      given_name: 'Alice',
      family_name: 'A',
      nonce: 'n-a1',
    };
    const userB: VerifiedGoogleClaims = {
      sub: 'google-reauth-b',
      email: 'reauth-b@gmail.com',
      email_verified: true,
      given_name: 'Bob',
      family_name: 'B',
      nonce: 'n-b1',
    };

    const initial = await login(userA, 'n-a1', { ip: '203.0.113.20' });
    expect(initial.statusCode).toBe(200);
    const oldToken: string = initial.json().sessionToken;

    // Reauth with a different Google account -> 403 REAUTH_ACCOUNT_MISMATCH
    const mismatch = await login(userB, 'n-b1', {
      reauth: true,
      sessionToken: oldToken,
      ip: '203.0.113.21',
    });
    expect(mismatch.statusCode).toBe(403);
    expect(mismatch.json().error.code).toBe('REAUTH_ACCOUNT_MISMATCH');

    // No user row was created for B, and A's old session still works
    const bCount = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM users WHERE google_id = $1`,
      [userB.sub],
    );
    expect(bCount.rows[0]!.count).toBe(0);

    const stillAlive = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: internalHeaders({ authorization: `Session ${oldToken}` }),
    });
    expect(stillAlive.statusCode).toBe(200);

    // Reauth with same Google account -> revokes old session, issues fresh session
    const matched = await login({ ...userA, nonce: 'n-a2' }, 'n-a2', {
      reauth: true,
      sessionToken: oldToken,
      ip: '203.0.113.22',
    });
    expect(matched.statusCode).toBe(200);
    const newToken: string = matched.json().sessionToken;
    expect(newToken).not.toBe(oldToken);

    const oldAfter = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: internalHeaders({ authorization: `Session ${oldToken}` }),
    });
    expect(oldAfter.statusCode).toBe(401);

    const newAfter = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: internalHeaders({ authorization: `Session ${newToken}` }),
    });
    expect(newAfter.statusCode).toBe(200);
  });

  it('queues exactly one EMAIL_WELCOME, holding only the user ID, on the sign-in that creates the account', async () => {
    const claims: VerifiedGoogleClaims = {
      sub: 'google-welcome-1',
      email: 'welcome.1@student.chula.ac.th',
      email_verified: true,
      name: 'ต้อนรับ ทดสอบ',
      hd: 'student.chula.ac.th',
      nonce: 'n-welcome',
    };
    const welcomeRows = (userId: string) =>
      owner.query<{ payload: Record<string, unknown> }>(
        `SELECT payload FROM outbox WHERE topic = 'EMAIL_WELCOME' AND payload->>'userId' = $1`,
        [userId],
      );

    const first = await login(claims, 'n-welcome', { ip: '203.0.113.21' });
    expect(first.statusCode).toBe(200);
    const userId = first.json().user.id as string;
    const afterFirst = await welcomeRows(userId);
    expect(afterFirst.rows.map((r) => r.payload)).toEqual([{ userId }]);

    // A returning sign-in updates the account and queues no second welcome.
    const second = await login(claims, 'n-welcome', { ip: '203.0.113.22' });
    expect(second.statusCode).toBe(200);
    expect(second.json().user.id).toBe(userId);
    expect((await welcomeRows(userId)).rows).toHaveLength(1);
  });

  it('queues one welcome when two first sign-ins for the same Google account race', async () => {
    const claims: VerifiedGoogleClaims = {
      sub: 'google-welcome-race',
      email: 'welcome.race@gmail.com',
      email_verified: true,
      nonce: 'n-race',
    };
    const results = await Promise.all([
      login(claims, 'n-race', { ip: '203.0.113.23' }),
      login(claims, 'n-race', { ip: '203.0.113.24' }),
    ]);
    expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
    const userId = results[0]!.json().user.id as string;
    expect(results[1]!.json().user.id).toBe(userId);
    const { rows } = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM outbox WHERE topic = 'EMAIL_WELCOME' AND payload->>'userId' = $1`,
      [userId],
    );
    expect(rows[0]!.count).toBe(1);
  });

  it('rejects banned users with 403 ACCOUNT_BANNED and creates no session', async () => {
    const bannedClaims: VerifiedGoogleClaims = {
      sub: 'google-banned-user',
      email: 'banned@gmail.com',
      email_verified: true,
      given_name: 'Banned',
      nonce: 'n-ban',
    };
    const { rows } = await owner.query<{ id: string }>(
      `INSERT INTO users (google_id, email, status, banned_reason)
       VALUES ($1, $2, 'BANNED', 'SCAM') RETURNING id`,
      [bannedClaims.sub, bannedClaims.email],
    );

    const res = await login(bannedClaims, 'n-ban', { ip: '203.0.113.30' });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('ACCOUNT_BANNED');

    const sessions = await owner.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM sessions WHERE user_id = $1`,
      [rows[0]!.id],
    );
    expect(sessions.rows[0]!.count).toBe(0);
  });

  it('enforces AUTH_REQUIRE_CHULA=true when enabled via config', async () => {
    const chulaOnlyApp = await createTestApp(
      makeTestConfig(database, storage, search, {
        AUTH_REQUIRE_CHULA: 'true',
        RUN_STARTUP_CHECKS: 'false',
      }),
    );
    try {
      const nonChula = await chulaOnlyApp.inject({
        method: 'POST',
        url: '/v1/auth/google',
        headers: internalHeaders({ 'x-client-ip': '203.0.113.40' }),
        payload: {
          idToken: JSON.stringify({
            sub: 'google-non-chula',
            email: 'fake@student.chula.ac.th', // email string alone must never grant Chula status
            email_verified: true,
            nonce: 'n-c',
          }),
          nonce: 'n-c',
        },
      });
      expect(nonChula.statusCode).toBe(403);
      expect(nonChula.json().error.code).toBe('CHULA_ACCOUNT_REQUIRED');
    } finally {
      await chulaOnlyApp.close();
    }
  });

  it('enforces per-IP login rate limit with Retry-After header', async () => {
    const attackerIp = '198.51.100.99';
    for (let i = 0; i < 10; i++) {
      const r = await login('invalid', `n-${i}`, { ip: attackerIp });
      expect(r.statusCode).toBe(401);
    }
    const limited = await login('invalid', 'n-11', { ip: attackerIp });
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('RATE_LIMITED');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);

    // A different IP is unaffected
    const otherIp = await login('invalid', 'n-other', { ip: '198.51.100.100' });
    expect(otherIp.statusCode).toBe(401);
  });

  it('exempts /v1/health from the global rate limit, preserves user quota behind PolicyGateGuard, and tolerates malformed X-Client-IP', async () => {
    const limiters = app.get<Limiters>(LIMITERS);
    await limiters.global.delete('all');

    // 1. Malformed X-Client-IP never crashes DB INET inserts
    const badIpLogin = await login(
      {
        sub: 'google-malformed-ip',
        email: 'malformed@student.chula.ac.th',
        email_verified: true,
        given_name: 'Malformed',
        hd: 'student.chula.ac.th',
        nonce: 'n-malformed',
      },
      'n-malformed',
      { ip: 'not-an-ip, 10.0.0.1' },
    );
    expect(badIpLogin.statusCode).toBe(200);
    const unackedToken: string = badIpLogin.json().sessionToken;
    const unackedUserId: string = badIpLogin.json().user.id;

    // 2. PolicyGateGuard rejects before UserRateLimitGuard consumes daily user points
    for (let i = 0; i < RATE_LIMITS.publish.points + 2; i++) {
      const blocked = await app.inject({
        method: 'POST',
        url: '/v1/items',
        headers: internalHeaders({ authorization: `Session ${unackedToken}` }),
        payload: {},
      });
      expect(blocked.statusCode).toBe(403);
      expect(blocked.json().error.code).toBe('POLICY_ACK_REQUIRED');
    }
    expect(await limiters.publish.get(unackedUserId)).toBeNull();

    // 3. Exhaust global bucket -> normal routes get 429 while /v1/health still returns 200
    await limiters.global.delete('all');
    await limiters.global.consume('all', limiters.global.points);
    const rateLimitedMeta = await app.inject({
      method: 'GET',
      url: '/v1/meta',
      headers: internalHeaders(),
    });
    expect(rateLimitedMeta.statusCode).toBe(429);

    const healthDuringSpike = await app.inject({
      method: 'GET',
      url: '/v1/health',
      headers: internalHeaders(),
    });
    expect(healthDuringSpike.statusCode).toBe(200);
    expect(healthDuringSpike.json().status).toBe('ok');

    await limiters.global.delete('all');
  });
});

describe('degraded health when Meilisearch stops', () => {
  it('reports status=degraded and search=down once Meilisearch is unreachable', async () => {
    await search.container.stop();

    const res = await app.inject({
      method: 'GET',
      url: '/v1/health',
      headers: internalHeaders(),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      status: 'degraded',
      db: 'ok',
      storage: 'ok',
      search: 'down',
    });
  });
});
