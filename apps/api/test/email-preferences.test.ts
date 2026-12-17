import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { insertItem, insertUser, startDatabase, type TestDatabase } from '@chula-marketplace/db/testing';
import { RATE_LIMITS } from '@chula-marketplace/shared';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { configureApp, createFastifyAdapter } from '../src/app-factory.ts';
import { AppModule } from '../src/app.module.ts';
import { parseConfig, type Config } from '../src/common/config.ts';
import type { Limiters } from '../src/common/limiters.ts';
import { createPinoLogger, NestPinoLogger } from '../src/common/logger.ts';
import { CONFIG, EMAIL_SENDER, LIMITERS } from '../src/common/tokens.ts';
import { signUnsubscribeToken } from '../src/data/adapters/email-unsubscribe.ts';
import type { EmailMessage, EmailSender } from '../src/data/adapters/email.adapter.ts';
import {
  GoogleAuthAdapter,
  type VerifiedGoogleClaims,
} from '../src/data/adapters/google-auth.adapter.ts';
import { OutboxService } from '../src/services/outbox.service.ts';

const INTERNAL_TOKEN = 'email-preferences-test-token';
const UNSUBSCRIBE_SECRET = 'email-preferences-test-secret-0123456789abcdef';

class FakeGoogleAuthAdapter {
  async verifyIdToken(idToken: string): Promise<VerifiedGoogleClaims | null> {
    return JSON.parse(idToken) as VerifiedGoogleClaims;
  }
}

class CapturingEmailSender implements EmailSender {
  readonly sent: EmailMessage[] = [];
  async send(message: EmailMessage): Promise<void> {
    this.sent.push(message);
  }
}

function makeConfig(database: TestDatabase): Config {
  // Garage and Meilisearch are never contacted here: no startup checks, workers or listings.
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
    EMAIL_PROVIDER: 'console',
    EMAIL_UNSUBSCRIBE_SECRET: UNSUBSCRIBE_SECRET,
    WEB_BASE_URL: 'http://localhost:3000',
    RUN_STARTUP_CHECKS: 'false',
    RUN_WORKERS: 'false',
  });
}

let database: TestDatabase;
let owner: pg.Client;
let app: NestFastifyApplication;
const sender = new CapturingEmailSender();
let ipCounter = 10;

function nextIp(): string {
  ipCounter = (ipCounter % 240) + 10;
  return `198.51.100.${ipCounter}`;
}

const headers = (extra: Record<string, string> = {}) => ({ 'x-internal-token': INTERNAL_TOKEN, ...extra });

async function signIn(sub: string, opts: { ack?: boolean } = {}): Promise<{ userId: string; token: string }> {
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
        name: 'ณัฐ เจริญสุข',
        given_name: 'ณัฐ',
        family_name: 'เจริญสุข',
        hd: 'student.chula.ac.th',
        nonce: `nonce-${sub}`,
      }),
      nonce: `nonce-${sub}`,
    },
  });
  expect(login.statusCode).toBe(200);
  const { sessionToken, user } = login.json();
  if (opts.ack === false) return { userId: user.id, token: sessionToken };
  const ack = await app.inject({
    method: 'POST',
    url: '/v1/me/policy-acks',
    headers: headers({ authorization: `Session ${sessionToken}`, 'x-client-ip': ip }),
  });
  expect(ack.statusCode).toBe(200);
  return { userId: user.id, token: sessionToken };
}

async function prefsOf(userId: string) {
  const { rows } = await owner.query(
    `SELECT email_expiry_reminders AS "expiryReminders", email_moderation_notices AS "moderationNotices"
     FROM users WHERE id = $1`,
    [userId],
  );
  return rows[0];
}

function unsubscribe(payload: Record<string, unknown>, ip = '203.0.113.50') {
  return app.inject({
    method: 'POST',
    url: '/v1/email/unsubscribe',
    headers: headers({ 'x-client-ip': ip }),
    payload,
  });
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
    .overrideProvider(EMAIL_SENDER)
    .useValue(sender)
    .compile();
  app = moduleRef.createNestApplication<NestFastifyApplication>(createFastifyAdapter(logger), {
    logger: new NestPinoLogger(logger),
  });
  configureApp(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

beforeEach(async () => {
  const limiters = app.get<Limiters>(LIMITERS);
  await limiters.global.delete('all');
});

afterAll(async () => {
  await app?.close();
  await owner?.end();
  await database?.container.stop().catch(() => undefined);
});

describe('GET /me and PATCH /me/email-preferences', () => {
  it('starts with both emails on, updates only the given preference, and logs field names', async () => {
    const user = await signIn('prefs-user');
    const auth = headers({ authorization: `Session ${user.token}` });

    const me = await app.inject({ method: 'GET', url: '/v1/me', headers: auth });
    expect(me.statusCode).toBe(200);
    expect(me.json().emailPreferences).toEqual({ expiryReminders: true, moderationNotices: true });

    const off = await app.inject({
      method: 'PATCH',
      url: '/v1/me/email-preferences',
      headers: auth,
      payload: { moderationNotices: false },
    });
    expect(off.statusCode).toBe(200);
    expect(off.json()).toEqual({ emailPreferences: { expiryReminders: true, moderationNotices: false } });
    expect(await prefsOf(user.userId)).toEqual({ expiryReminders: true, moderationNotices: false });

    const both = await app.inject({
      method: 'PATCH',
      url: '/v1/me/email-preferences',
      headers: auth,
      payload: { expiryReminders: false, moderationNotices: true },
    });
    expect(both.json()).toEqual({ emailPreferences: { expiryReminders: false, moderationNotices: true } });

    const meAfter = await app.inject({ method: 'GET', url: '/v1/me', headers: auth });
    expect(meAfter.json().emailPreferences).toEqual({ expiryReminders: false, moderationNotices: true });

    const logs = await owner.query(
      `SELECT metadata->'fields' AS fields FROM access_logs
       WHERE event_type = 'PROFILE_UPDATED' AND actor_id = $1 ORDER BY created_at, id`,
      [user.userId],
    );
    expect(logs.rows.map((r) => r.fields)).toEqual([
      ['emailPreferences.moderationNotices'],
      ['emailPreferences.expiryReminders', 'emailPreferences.moderationNotices'],
    ]);

    const exported = await app.inject({ method: 'GET', url: '/v1/me/export', headers: auth });
    expect(exported.statusCode).toBe(200);
    expect(exported.json().profile.emailPreferences).toEqual({ expiryReminders: false, moderationNotices: true });
  });

  it('lets a user who has not accepted the current policy turn emails off', async () => {
    const { userId, token } = await signIn('prefs-no-ack', { ack: false });
    const res = await app.inject({
      method: 'PATCH',
      url: '/v1/me/email-preferences',
      headers: headers({ authorization: `Session ${token}`, 'x-client-ip': nextIp() }),
      payload: { expiryReminders: false },
    });
    expect(res.statusCode).toBe(200);
    expect(await prefsOf(userId)).toEqual({ expiryReminders: false, moderationNotices: true });
  });

  it('rejects an empty, unknown or non-boolean body, and requires a session', async () => {
    const user = await signIn('prefs-validation');
    const auth = headers({ authorization: `Session ${user.token}` });
    for (const payload of [{}, { expiryReminders: 'no' }, { expiryReminders: true, marketing: false }]) {
      const res = await app.inject({ method: 'PATCH', url: '/v1/me/email-preferences', headers: auth, payload });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_FAILED');
    }
    expect(await prefsOf(user.userId)).toEqual({ expiryReminders: true, moderationNotices: true });

    const anonymous = await app.inject({
      method: 'PATCH',
      url: '/v1/me/email-preferences',
      headers: headers(),
      payload: { expiryReminders: false },
    });
    expect(anonymous.statusCode).toBe(401);
  });
});

describe('POST /email/unsubscribe', () => {
  it('turns the signed category off with 204, repeats harmlessly, and leaves the other category alone', async () => {
    const userId = await insertUser(owner);
    const token = signUnsubscribeToken(UNSUBSCRIBE_SECRET, userId, 'expiry');

    const first = await unsubscribe({ userId, category: 'expiry', token });
    expect(first.statusCode).toBe(204);
    expect(first.body).toBe('');
    expect(await prefsOf(userId)).toEqual({ expiryReminders: false, moderationNotices: true });

    const again = await unsubscribe({ userId, category: 'expiry', token });
    expect(again.statusCode).toBe(204);
    expect(await prefsOf(userId)).toEqual({ expiryReminders: false, moderationNotices: true });

    const moderation = await unsubscribe({
      userId,
      category: 'moderation',
      token: signUnsubscribeToken(UNSUBSCRIBE_SECRET, userId, 'moderation'),
    });
    expect(moderation.statusCode).toBe(204);
    expect(await prefsOf(userId)).toEqual({ expiryReminders: false, moderationNotices: false });
  });

  it('refuses a token for another user, another category or another secret with 403', async () => {
    const userId = await insertUser(owner);
    const otherId = await insertUser(owner);
    for (const token of [
      signUnsubscribeToken(UNSUBSCRIBE_SECRET, otherId, 'expiry'),
      signUnsubscribeToken(UNSUBSCRIBE_SECRET, userId, 'moderation'),
      signUnsubscribeToken('x'.repeat(40), userId, 'expiry'),
      'A'.repeat(43),
    ]) {
      const res = await unsubscribe({ userId, category: 'expiry', token });
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('FORBIDDEN');
    }
    expect(await prefsOf(userId)).toEqual({ expiryReminders: true, moderationNotices: true });
  });

  it('answers 204 for a correctly signed link to an account that does not exist', async () => {
    const ghost = randomUUID();
    const res = await unsubscribe({
      userId: ghost,
      category: 'moderation',
      token: signUnsubscribeToken(UNSUBSCRIBE_SECRET, ghost, 'moderation'),
    });
    expect(res.statusCode).toBe(204);
  });

  it('validates the body and requires the internal token', async () => {
    const bad = await unsubscribe({ userId: 'not-a-uuid', category: 'marketing', token: 'short' });
    expect(bad.statusCode).toBe(400);
    const noToken = await app.inject({
      method: 'POST',
      url: '/v1/email/unsubscribe',
      payload: { userId: randomUUID(), category: 'expiry', token: 'A'.repeat(43) },
    });
    expect(noToken.statusCode).toBe(401);
  });

  it('is rate limited per IP', async () => {
    const ip = '203.0.113.99';
    const ghost = randomUUID();
    const payload = { userId: ghost, category: 'expiry', token: signUnsubscribeToken(UNSUBSCRIBE_SECRET, ghost, 'expiry') };
    for (let i = 0; i < RATE_LIMITS.unsubscribe.points; i++) {
      expect((await unsubscribe(payload, ip)).statusCode).toBe(204);
    }
    const limited = await unsubscribe(payload, ip);
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('RATE_LIMITED');
    // Another address is unaffected.
    expect((await unsubscribe(payload, '203.0.113.98')).statusCode).toBe(204);
  });
});

describe('outbox emails and preferences', () => {
  it('reads the preferences at send time and skips only the emails the seller turned off', async () => {
    const sellerId = await insertUser(owner, { email_expiry_reminders: false });
    const expired = await insertItem(owner, sellerId, { expires_at: new Date(Date.now() - 3_600_000) });
    const hidden = await insertItem(owner, sellerId, { status: 'UNDER_REVIEW' });
    await owner.query(`DELETE FROM outbox`);
    await owner.query(
      `INSERT INTO outbox (topic, payload) VALUES
         ('EMAIL_EXPIRY_REMINDER', $1), ('EMAIL_LISTING_HIDDEN', $2), ('EMAIL_WELCOME', $3)`,
      [{ itemId: expired }, { itemId: hidden }, { userId: sellerId }],
    );
    sender.sent.length = 0;

    await app.get(OutboxService).processBatch();

    expect(sender.sent.map((m) => m.kind).sort()).toEqual(['LISTING_HIDDEN', 'WELCOME']);
    expect(sender.sent.find((m) => m.kind === 'LISTING_HIDDEN')).toMatchObject({
      userId: sellerId,
      category: 'moderation',
      itemId: hidden,
    });
    // The skipped reminder is completed like a sent email, not left to retry.
    const { rows } = await owner.query(`SELECT count(*)::int AS n FROM outbox WHERE done_at IS NULL`);
    expect(rows[0]).toEqual({ n: 0 });
  });
});
