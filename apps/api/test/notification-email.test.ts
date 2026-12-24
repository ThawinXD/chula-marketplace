import 'reflect-metadata';
import { Writable } from 'node:stream';
import { insertItem, startDatabase, type TestDatabase } from '@chula-marketplace/db/testing';
import { RATE_LIMITS } from '@chula-marketplace/shared';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import type pg from 'pg';
import pino from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { configureApp, createFastifyAdapter } from '../src/app-factory.ts';
import { AppModule } from '../src/app.module.ts';
import { parseConfig, type Config } from '../src/common/config.ts';
import type { Limiters } from '../src/common/limiters.ts';
import { NestPinoLogger } from '../src/common/logger.ts';
import { CONFIG, EMAIL_SENDER, LIMITERS, PINO_LOGGER } from '../src/common/tokens.ts';
import { EmailVerificationCodes } from '../src/data/adapters/email-verification-code.ts';
import {
  PermanentEmailError,
  type EmailMessage,
  type EmailSender,
} from '../src/data/adapters/email.adapter.ts';
import {
  GoogleAuthAdapter,
  type VerifiedGoogleClaims,
} from '../src/data/adapters/google-auth.adapter.ts';
import { OutboxService } from '../src/services/outbox.service.ts';

const INTERNAL_TOKEN = 'notification-email-test-token';
const UNSUBSCRIBE_SECRET = 'notification-email-test-secret-0123456789abcdef';

class FakeGoogleAuthAdapter {
  async verifyIdToken(idToken: string): Promise<VerifiedGoogleClaims | null> {
    return JSON.parse(idToken) as VerifiedGoogleClaims;
  }
}

class CapturingEmailSender implements EmailSender {
  readonly sent: EmailMessage[] = [];
  onSend?: (message: EmailMessage) => Promise<void>;
  async send(message: EmailMessage): Promise<void> {
    if (this.onSend) await this.onSend(message);
    this.sent.push(message);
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
const logLines: string[] = [];
let ipCounter = 10;

function nextIp(): string {
  ipCounter = (ipCounter % 240) + 10;
  return `198.51.100.${ipCounter}`;
}

const headers = (extra: Record<string, string> = {}) => ({
  'x-internal-token': INTERNAL_TOKEN,
  ...extra,
});

function wrongCodeFor(realCode: string): string {
  return realCode === '000000' ? '000001' : '000000';
}

async function signIn(
  sub: string,
  opts: { ack?: boolean } = {},
): Promise<{ userId: string; token: string; email: string }> {
  const ip = nextIp();
  const email = `${sub}@student.chula.ac.th`;
  const login = await app.inject({
    method: 'POST',
    url: '/v1/auth/google',
    headers: headers({ 'x-client-ip': ip }),
    payload: {
      idToken: JSON.stringify({
        sub,
        email,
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
  if (opts.ack === false) return { userId: user.id, token: sessionToken, email };
  const ack = await app.inject({
    method: 'POST',
    url: '/v1/me/policy-acks',
    headers: headers({ authorization: `Session ${sessionToken}`, 'x-client-ip': ip }),
  });
  expect(ack.statusCode).toBe(200);
  return { userId: user.id, token: sessionToken, email };
}

async function pendingRowOf(userId: string) {
  const { rows } = await owner.query<{
    id: string;
    email: string;
    attempts: number;
    created_at: Date;
    expires_at: Date;
    send_failed_at: Date | null;
  }>(
    `SELECT id, email, attempts, created_at, expires_at, send_failed_at
     FROM notification_email_verifications WHERE user_id = $1`,
    [userId],
  );
  return rows[0] ?? null;
}

async function backdateCreated(userId: string, interval = '61 seconds') {
  await owner.query(
    `UPDATE notification_email_verifications
     SET created_at = NOW() - $2::interval
     WHERE user_id = $1`,
    [userId, interval],
  );
}

beforeAll(async () => {
  database = await startDatabase();
  owner = await database.connect();
  const stream = new Writable({
    write(chunk, _enc, cb) {
      logLines.push(String(chunk));
      cb();
    },
  });
  const logger = pino({ level: 'info' }, stream);
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CONFIG)
    .useValue(makeConfig(database))
    .overrideProvider(PINO_LOGGER)
    .useValue(logger)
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
  sender.sent.length = 0;
  sender.onSend = undefined;
  logLines.length = 0;
});

afterAll(async () => {
  await app?.close();
  await owner?.end();
  await database?.container.stop().catch(() => undefined);
});

describe('notification email API', () => {
  it('requests a change, shows pending in GET /me, queues { verificationId }, and confirms with the code', async () => {
    const user = await signIn('ne-happy');
    const auth = headers({ authorization: `Session ${user.token}` });

    const reqRes = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: '  Alt.Happy@Example.COM  ' },
    });
    expect(reqRes.statusCode).toBe(200);
    const reqBody = reqRes.json();
    expect(reqBody.address).toBeNull();
    expect(reqBody.pending).toMatchObject({
      email: 'alt.happy@example.com',
      sendFailed: false,
    });

    const meBefore = await app.inject({ method: 'GET', url: '/v1/me', headers: auth });
    expect(meBefore.statusCode).toBe(200);
    expect(meBefore.json().notificationEmail).toEqual(reqBody);

    const pending = await pendingRowOf(user.userId);
    expect(pending).not.toBeNull();

    const outboxRows = await owner.query<{ payload: Record<string, unknown> }>(
      `SELECT payload FROM outbox
       WHERE topic = 'EMAIL_ADDRESS_CODE' AND payload->>'verificationId' = $1`,
      [pending!.id],
    );
    expect(outboxRows.rows).toHaveLength(1);
    expect(outboxRows.rows[0]!.payload).toEqual({ verificationId: pending!.id });

    const code = app.get(EmailVerificationCodes).codeFor(pending!.id);
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email/verify',
      headers: auth,
      payload: { code },
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json()).toEqual({ address: 'alt.happy@example.com', pending: null });

    const meAfter = await app.inject({ method: 'GET', url: '/v1/me', headers: auth });
    expect(meAfter.json().notificationEmail).toEqual({
      address: 'alt.happy@example.com',
      pending: null,
    });

    const logs = await owner.query<{ metadata: Record<string, unknown> }>(
      `SELECT metadata FROM access_logs
       WHERE event_type = 'PROFILE_UPDATED' AND actor_id = $1`,
      [user.userId],
    );
    expect(logs.rows).toHaveLength(1);
    expect(logs.rows[0]!.metadata['fields']).toEqual(['notificationEmail']);
    const metaText = JSON.stringify(logs.rows[0]!.metadata);
    expect(metaText).not.toContain('alt.happy@example.com');
    expect(metaText).not.toContain(code);
  });

  it('tracks wrong attempts and drops the pending verification on the 5th wrong guess', async () => {
    const user = await signIn('ne-wrong');
    const auth = headers({ authorization: `Session ${user.token}` });

    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/notification-email',
          headers: auth,
          payload: { email: 'wrong@example.com' },
        })
      ).statusCode,
    ).toBe(200);

    const pending = (await pendingRowOf(user.userId))!;
    const realCode = app.get(EmailVerificationCodes).codeFor(pending.id);
    const badCode = wrongCodeFor(realCode);

    const first = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email/verify',
      headers: auth,
      payload: { code: badCode },
    });
    expect(first.statusCode).toBe(422);
    expect(first.json().error.code).toBe('EMAIL_CODE_INVALID');
    expect(first.json().error.details).toEqual({ attemptsLeft: 4 });
    expect((await pendingRowOf(user.userId))?.attempts).toBe(1);

    for (const expectedLeft of [3, 2, 1]) {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/me/notification-email/verify',
        headers: auth,
        payload: { code: badCode },
      });
      expect(res.statusCode).toBe(422);
      expect(res.json().error.details).toEqual({ attemptsLeft: expectedLeft });
    }

    const fifth = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email/verify',
      headers: auth,
      payload: { code: badCode },
    });
    expect(fifth.statusCode).toBe(409);
    expect(fifth.json().error.code).toBe('EMAIL_CODE_EXPIRED');
    expect(await pendingRowOf(user.userId)).toBeNull();

    const after = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email/verify',
      headers: auth,
      payload: { code: realCode },
    });
    expect(after.statusCode).toBe(409);
    expect(after.json().error.code).toBe('EMAIL_CODE_EXPIRED');
  });

  it('keeps the 60-second wait after the tries run out or the change is cancelled', async () => {
    for (const how of ['wrong codes', 'cancel'] as const) {
      const user = await signIn(`ne-wait-${how.replace(' ', '-')}`);
      const auth = headers({ authorization: `Session ${user.token}` });
      const request = (email: string) =>
        app.inject({
          method: 'POST',
          url: '/v1/me/notification-email',
          headers: auth,
          payload: { email },
        });

      expect((await request('first@example.com')).statusCode).toBe(200);
      if (how === 'cancel') {
        const cancelled = await app.inject({
          method: 'DELETE',
          url: '/v1/me/notification-email',
          headers: auth,
        });
        expect(cancelled.statusCode).toBe(200);
      } else {
        const pending = (await pendingRowOf(user.userId))!;
        const badCode = wrongCodeFor(app.get(EmailVerificationCodes).codeFor(pending.id));
        for (let i = 0; i < 5; i++) {
          await app.inject({
            method: 'POST',
            url: '/v1/me/notification-email/verify',
            headers: auth,
            payload: { code: badCode },
          });
        }
      }
      // The address itself is not kept just to enforce the wait.
      expect(await pendingRowOf(user.userId)).toBeNull();

      const again = await request('second@example.com');
      expect(again.statusCode, how).toBe(429);
      expect(again.json().error.code).toBe('RATE_LIMITED');
      expect(Number(again.headers['retry-after'])).toBeGreaterThanOrEqual(1);
      expect(Number(again.headers['retry-after'])).toBeLessThanOrEqual(60);

      await app.get<Limiters>(LIMITERS).emailCodeWait.delete(user.userId);
      expect((await request('second@example.com')).statusCode, how).toBe(200);
    }
  });

  it('refuses every code, even the right one, after the daily limit of wrong codes', async () => {
    const user = await signIn('ne-daily-guesses');
    const auth = headers({ authorization: `Session ${user.token}` });
    const verify = (code: string) =>
      app.inject({
        method: 'POST',
        url: '/v1/me/notification-email/verify',
        headers: auth,
        payload: { code },
      });
    const limiters = app.get<Limiters>(LIMITERS);

    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'guessed@example.com' },
    });
    const pending = (await pendingRowOf(user.userId))!;
    const realCode = app.get(EmailVerificationCodes).codeFor(pending.id);

    // One short of the limit: the next wrong code is still checked, and counted.
    await limiters.emailCodeGuess.penalty(user.userId, RATE_LIMITS.emailCodeGuess.points - 1);
    expect((await verify(wrongCodeFor(realCode))).statusCode).toBe(422);

    const blocked = await verify(realCode);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(60);

    const me = await app.inject({ method: 'GET', url: '/v1/me', headers: auth });
    expect(me.json().notificationEmail.address).toBeNull();
  });

  it('checks no more than 5 wrong codes when 10 guesses arrive in parallel', async () => {
    const user = await signIn('ne-race-wrong');
    const auth = headers({ authorization: `Session ${user.token}` });

    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/me/notification-email',
          headers: auth,
          payload: { email: 'race@example.com' },
        })
      ).statusCode,
    ).toBe(200);

    const pending = (await pendingRowOf(user.userId))!;
    const badCode = wrongCodeFor(app.get(EmailVerificationCodes).codeFor(pending.id));

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        app.inject({
          method: 'POST',
          url: '/v1/me/notification-email/verify',
          headers: auth,
          payload: { code: badCode },
        }),
      ),
    );
    const statuses = results.map((r) => r.statusCode).sort((a, b) => a - b);
    expect(statuses).toEqual([409, 409, 409, 409, 409, 409, 422, 422, 422, 422]);
    expect(await pendingRowOf(user.userId)).toBeNull();
  });

  it('rejects an expired code, keeps the confirmed address, and hides expired pending in GET /me', async () => {
    const user = await signIn('ne-expired');
    const auth = headers({ authorization: `Session ${user.token}` });

    // First confirm an address so we can verify it stays intact when a later change expires.
    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'kept@example.com' },
    });
    const first = (await pendingRowOf(user.userId))!;
    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email/verify',
      headers: auth,
      payload: { code: app.get(EmailVerificationCodes).codeFor(first.id) },
    });

    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'later@example.com' },
    });
    const second = (await pendingRowOf(user.userId))!;
    await owner.query(
      `UPDATE notification_email_verifications SET expires_at = NOW() - INTERVAL '1 minute' WHERE user_id = $1`,
      [user.userId],
    );

    const me = await app.inject({ method: 'GET', url: '/v1/me', headers: auth });
    expect(me.json().notificationEmail).toEqual({ address: 'kept@example.com', pending: null });

    const verify = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email/verify',
      headers: auth,
      payload: { code: app.get(EmailVerificationCodes).codeFor(second.id) },
    });
    expect(verify.statusCode).toBe(409);
    expect(verify.json().error.code).toBe('EMAIL_CODE_EXPIRED');
    expect((await app.inject({ method: 'GET', url: '/v1/me', headers: auth })).json().notificationEmail).toEqual({
      address: 'kept@example.com',
      pending: null,
    });
  });

  it('enforces the 60-second cooldown, serializes parallel requests, and invalidates older codes', async () => {
    const user = await signIn('ne-cooldown');
    const auth = headers({ authorization: `Session ${user.token}` });

    const pair = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/v1/me/notification-email',
        headers: auth,
        payload: { email: 'cool@example.com' },
      }),
      app.inject({
        method: 'POST',
        url: '/v1/me/notification-email',
        headers: auth,
        payload: { email: 'cool@example.com' },
      }),
    ]);
    expect(pair.map((r) => r.statusCode).sort((a, b) => a - b)).toEqual([200, 429]);
    const limited = pair.find((r) => r.statusCode === 429)!;
    const retryAfter = Number(limited.headers['retry-after']);
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(60);

    const first = (await pendingRowOf(user.userId))!;
    const oldCode = app.get(EmailVerificationCodes).codeFor(first.id);

    await backdateCreated(user.userId);
    const secondRes = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'cool@example.com' },
    });
    expect(secondRes.statusCode).toBe(200);
    const second = (await pendingRowOf(user.userId))!;
    expect(second.id).not.toBe(first.id);

    const oldAttempt = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email/verify',
      headers: auth,
      payload: { code: oldCode },
    });
    expect(oldAttempt.statusCode).toBe(422);
    expect(oldAttempt.json().error.code).toBe('EMAIL_CODE_INVALID');

    const newCode = app.get(EmailVerificationCodes).codeFor(second.id);
    const ok = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email/verify',
      headers: auth,
      payload: { code: newCode },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ address: 'cool@example.com', pending: null });
  });

  it('rejects the Google address or current confirmed address in any case without queueing or consuming daily limit', async () => {
    const user = await signIn('ne-same');
    const auth = headers({ authorization: `Session ${user.token}` });
    const limiters = app.get<Limiters>(LIMITERS);

    const googleRes = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: user.email.toUpperCase() },
    });
    expect(googleRes.statusCode).toBe(409);
    expect(googleRes.json().error.code).toBe('INVALID_STATE');

    // Confirm an alternate address, then keep it while requesting a different one.
    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'current@example.com' },
    });
    const first = (await pendingRowOf(user.userId))!;
    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email/verify',
      headers: auth,
      payload: { code: app.get(EmailVerificationCodes).codeFor(first.id) },
    });

    const sameCurrent = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'CURRENT@Example.COM' },
    });
    expect(sameCurrent.statusCode).toBe(409);
    expect(sameCurrent.json().error.code).toBe('INVALID_STATE');

    const replaceReq = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'next@example.com' },
    });
    expect(replaceReq.statusCode).toBe(200);
    expect(replaceReq.json().address).toBe('current@example.com');
    expect(replaceReq.json().pending.email).toBe('next@example.com');

    // Cooldown refusal must not consume the daily limiter either.
    const cooled = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'third@example.com' },
    });
    expect(cooled.statusCode).toBe(429);
    expect(await limiters.emailCode.get(user.userId)).toBeNull();
  });

  it('deletes confirmed and pending addresses idempotently with a single access log', async () => {
    const user = await signIn('ne-delete');
    const auth = headers({ authorization: `Session ${user.token}` });

    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'del@example.com' },
    });
    const first = (await pendingRowOf(user.userId))!;
    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email/verify',
      headers: auth,
      payload: { code: app.get(EmailVerificationCodes).codeFor(first.id) },
    });
    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'del-pending@example.com' },
    });

    const del1 = await app.inject({
      method: 'DELETE',
      url: '/v1/me/notification-email',
      headers: auth,
    });
    expect(del1.statusCode).toBe(200);
    expect(del1.json()).toEqual({ address: null, pending: null });
    expect(await pendingRowOf(user.userId)).toBeNull();

    const del2 = await app.inject({
      method: 'DELETE',
      url: '/v1/me/notification-email',
      headers: auth,
    });
    expect(del2.statusCode).toBe(200);
    expect(del2.json()).toEqual({ address: null, pending: null });

    const logs = await owner.query<{ metadata: Record<string, unknown> }>(
      `SELECT metadata FROM access_logs
       WHERE event_type = 'PROFILE_UPDATED' AND actor_id = $1 ORDER BY created_at, id`,
      [user.userId],
    );
    // One for confirm, one for first delete, none for repeat delete.
    expect(logs.rows).toHaveLength(2);
    expect(logs.rows.map((r) => r.metadata['fields'])).toEqual([
      ['notificationEmail'],
      ['notificationEmail'],
    ]);
  });

  it('requires policy ack for POSTs but exempts DELETE', async () => {
    const user = await signIn('ne-no-ack', { ack: false });
    const auth = headers({ authorization: `Session ${user.token}` });

    const reqRes = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'noack@example.com' },
    });
    expect(reqRes.statusCode).toBe(403);
    expect(reqRes.json().error.code).toBe('POLICY_ACK_REQUIRED');

    const verifyRes = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email/verify',
      headers: auth,
      payload: { code: '123456' },
    });
    expect(verifyRes.statusCode).toBe(403);
    expect(verifyRes.json().error.code).toBe('POLICY_ACK_REQUIRED');

    const delRes = await app.inject({
      method: 'DELETE',
      url: '/v1/me/notification-email',
      headers: auth,
    });
    expect(delRes.statusCode).toBe(200);
    expect(delRes.json()).toEqual({ address: null, pending: null });
  });

  it('includes notificationEmail in data export and clears both tables on account erasure', async () => {
    const user = await signIn('ne-erase');
    const auth = headers({ authorization: `Session ${user.token}` });

    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'erase@example.com' },
    });
    const first = (await pendingRowOf(user.userId))!;
    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email/verify',
      headers: auth,
      payload: { code: app.get(EmailVerificationCodes).codeFor(first.id) },
    });
    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'erase-pending@example.com' },
    });

    const exported = await app.inject({ method: 'GET', url: '/v1/me/export', headers: auth });
    expect(exported.statusCode).toBe(200);
    expect(exported.json().profile.notificationEmail).toMatchObject({
      address: 'erase@example.com',
      pending: { email: 'erase-pending@example.com', sendFailed: false },
    });

    const erased = await app.inject({
      method: 'DELETE',
      url: '/v1/me',
      headers: auth,
      payload: { confirm: 'DELETE MY ACCOUNT' },
    });
    expect(erased.statusCode).toBe(200);

    const verifiedCount = await owner.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM notification_emails WHERE user_id = $1`,
      [user.userId],
    );
    const pendingCount = await owner.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM notification_email_verifications WHERE user_id = $1`,
      [user.userId],
    );
    expect(verifiedCount.rows[0]!.n).toBe(0);
    expect(pendingCount.rows[0]!.n).toBe(0);
  });

  it('enforces the daily accepted-send limit without counting unsent requests', async () => {
    const unsentUser = await signIn('ne-unsent-six');
    const unsentAuth = headers({ authorization: `Session ${unsentUser.token}` });
    for (let i = 0; i < 6; i++) {
      if (i > 0) await backdateCreated(unsentUser.userId);
      const res = await app.inject({
        method: 'POST',
        url: '/v1/me/notification-email',
        headers: unsentAuth,
        payload: { email: `unsent-${i}@example.com` },
      });
      expect(res.statusCode).toBe(200);
    }

    const limitedUser = await signIn('ne-daily-limit');
    const limitedAuth = headers({ authorization: `Session ${limitedUser.token}` });
    const limiters = app.get<Limiters>(LIMITERS);
    await limiters.emailCode.penalty(limitedUser.userId, 5);

    const blocked = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: limitedAuth,
      payload: { email: 'blocked@example.com' },
    });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(60);
    expect(await pendingRowOf(limitedUser.userId)).toBeNull();
  });
});

describe('outbox delivery and routing', () => {
  async function confirmEmail(auth: Record<string, string>, userId: string, email: string) {
    const reqRes = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email },
    });
    expect(reqRes.statusCode).toBe(200);
    const pending = (await pendingRowOf(userId))!;
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email/verify',
      headers: auth,
      payload: { code: app.get(EmailVerificationCodes).codeFor(pending.id) },
    });
    expect(verifyRes.statusCode).toBe(200);
  }

  async function clearOutbox() {
    await owner.query(`DELETE FROM outbox`);
    sender.sent.length = 0;
    logLines.length = 0;
  }

  it('sends ADDRESS_CODE to the new address, counts it, and the code confirms the address', async () => {
    await clearOutbox();
    const user = await signIn('outbox-send-ok');
    const auth = headers({ authorization: `Session ${user.token}` });
    await owner.query(`DELETE FROM outbox`); // drop welcome email

    const reqRes = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'verify-me@example.com' },
    });
    expect(reqRes.statusCode).toBe(200);

    await app.get(OutboxService).processBatch();

    expect(sender.sent).toHaveLength(1);
    const msg = sender.sent[0]!;
    expect(msg.kind).toBe('ADDRESS_CODE');
    if (msg.kind !== 'ADDRESS_CODE') throw new Error('expected ADDRESS_CODE');
    expect(msg.to).toBe('verify-me@example.com');
    expect(msg.userId).toBe(user.userId);

    const daily = await app.get<Limiters>(LIMITERS).emailCode.get(user.userId);
    expect(daily?.consumedPoints).toBe(1);

    const verifyRes = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email/verify',
      headers: auth,
      payload: { code: msg.code },
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json()).toEqual({ address: 'verify-me@example.com', pending: null });
  });

  it('skips sending when replaced, expired, erased, or banned and marks outbox rows done', async () => {
    await clearOutbox();
    const limiters = app.get<Limiters>(LIMITERS);

    // Replaced
    const replaced = await signIn('outbox-replaced');
    const replacedAuth = headers({ authorization: `Session ${replaced.token}` });
    await owner.query(`DELETE FROM outbox`);
    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: replacedAuth,
      payload: { email: 'old-addr@example.com' },
    });
    await backdateCreated(replaced.userId);
    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: replacedAuth,
      payload: { email: 'new-addr@example.com' },
    });
    await app.get(OutboxService).processBatch();
    expect(sender.sent.map((m) => m.to)).toEqual(['new-addr@example.com']);
    expect((await limiters.emailCode.get(replaced.userId))?.consumedPoints).toBe(1);

    // Expired
    await clearOutbox();
    const expired = await signIn('outbox-expired');
    await owner.query(`DELETE FROM outbox`);
    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: headers({ authorization: `Session ${expired.token}` }),
      payload: { email: 'exp@example.com' },
    });
    await owner.query(
      `UPDATE notification_email_verifications SET expires_at = NOW() - INTERVAL '1 minute' WHERE user_id = $1`,
      [expired.userId],
    );
    await app.get(OutboxService).processBatch();
    expect(sender.sent).toHaveLength(0);
    expect(await limiters.emailCode.get(expired.userId)).toBeNull();

    // Erased
    await clearOutbox();
    const erased = await signIn('outbox-erased');
    const erasedAuth = headers({ authorization: `Session ${erased.token}` });
    await owner.query(`DELETE FROM outbox`);
    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: erasedAuth,
      payload: { email: 'gone@example.com' },
    });
    await app.inject({
      method: 'DELETE',
      url: '/v1/me',
      headers: erasedAuth,
      payload: { confirm: 'DELETE MY ACCOUNT' },
    });
    await app.get(OutboxService).processBatch();
    expect(sender.sent).toHaveLength(0);

    // Banned
    await clearOutbox();
    const banned = await signIn('outbox-banned');
    await owner.query(`DELETE FROM outbox`);
    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: headers({ authorization: `Session ${banned.token}` }),
      payload: { email: 'ban@example.com' },
    });
    await owner.query(
      `UPDATE users SET status = 'BANNED', banned_reason = 'SPAM' WHERE id = $1`,
      [banned.userId],
    );
    await app.get(OutboxService).processBatch();
    expect(sender.sent).toHaveLength(0);

    const pendingOutbox = await owner.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM outbox WHERE done_at IS NULL`,
    );
    expect(pendingOutbox.rows[0]!.n).toBe(0);
  });

  it('records permanent rejections without counting them or logging PII, and clears sendFailed on retry request', async () => {
    await clearOutbox();
    const user = await signIn('outbox-perm-fail');
    const auth = headers({ authorization: `Session ${user.token}` });
    await owner.query(`DELETE FROM outbox`);

    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'refused@example.com' },
    });
    const pending = (await pendingRowOf(user.userId))!;
    const code = app.get(EmailVerificationCodes).codeFor(pending.id);

    sender.onSend = async () => {
      throw new PermanentEmailError(422, 'validation_error');
    };
    await app.get(OutboxService).processBatch();

    const undone = await owner.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM outbox WHERE done_at IS NULL`,
    );
    expect(undone.rows[0]!.n).toBe(0);

    const me = await app.inject({ method: 'GET', url: '/v1/me', headers: auth });
    expect(me.json().notificationEmail.pending).toMatchObject({
      email: 'refused@example.com',
      sendFailed: true,
    });
    expect(await app.get<Limiters>(LIMITERS).emailCode.get(user.userId)).toBeNull();

    const logs = logLines.join('');
    expect(logs).toContain('rejected permanently');
    expect(logs).not.toContain('refused@example.com');
    expect(logs).not.toContain(code);

    await backdateCreated(user.userId);
    const retryReq = await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'fixed@example.com' },
    });
    expect(retryReq.statusCode).toBe(200);
    expect(retryReq.json().pending).toMatchObject({
      email: 'fixed@example.com',
      sendFailed: false,
    });
  });

  it('retries transient failures without marking sendFailed or double-counting the daily limit', async () => {
    await clearOutbox();
    const user = await signIn('outbox-transient');
    const auth = headers({ authorization: `Session ${user.token}` });
    await owner.query(`DELETE FROM outbox`);

    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'flaky@example.com' },
    });

    let failOnce = true;
    sender.onSend = async () => {
      if (failOnce) {
        failOnce = false;
        throw new Error('provider 503');
      }
    };

    await app.get(OutboxService).processBatch();

    const rowAfterFail = await owner.query<{ attempts: number; done_at: Date | null }>(
      `SELECT attempts, done_at FROM outbox WHERE topic = 'EMAIL_ADDRESS_CODE'`,
    );
    expect(rowAfterFail.rows[0]!.attempts).toBe(1);
    expect(rowAfterFail.rows[0]!.done_at).toBeNull();

    const meMid = await app.inject({ method: 'GET', url: '/v1/me', headers: auth });
    expect(meMid.json().notificationEmail.pending.sendFailed).toBe(false);
    expect(await app.get<Limiters>(LIMITERS).emailCode.get(user.userId)).toBeNull();

    await owner.query(`UPDATE outbox SET next_attempt_at = NOW() WHERE topic = 'EMAIL_ADDRESS_CODE'`);
    await app.get(OutboxService).processBatch();

    expect(sender.sent).toHaveLength(1);
    expect((await app.get<Limiters>(LIMITERS).emailCode.get(user.userId))?.consumedPoints).toBe(1);
    const undone = await owner.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM outbox WHERE done_at IS NULL`,
    );
    expect(undone.rows[0]!.n).toBe(0);
  });

  it('does not mark a newer verification as failed when a refusal arrives for the replaced one', async () => {
    await clearOutbox();
    const user = await signIn('outbox-late-refusal');
    const auth = headers({ authorization: `Session ${user.token}` });
    await owner.query(`DELETE FROM outbox`);

    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'first-bad@example.com' },
    });

    sender.onSend = async (msg) => {
      if (msg.to === 'first-bad@example.com') {
        await backdateCreated(user.userId);
        const replaceRes = await app.inject({
          method: 'POST',
          url: '/v1/me/notification-email',
          headers: auth,
          payload: { email: 'second-good@example.com' },
        });
        expect(replaceRes.statusCode).toBe(200);
        throw new PermanentEmailError(422, 'validation_error');
      }
    };

    await app.get(OutboxService).processBatch();

    const me = await app.inject({ method: 'GET', url: '/v1/me', headers: auth });
    expect(me.json().notificationEmail.pending).toMatchObject({
      email: 'second-good@example.com',
      sendFailed: false,
    });
  });

  it('routes listing emails to the confirmed address, keeps WELCOME on Google, respects pending and preferences, and reverts on DELETE', async () => {
    await clearOutbox();
    const user = await signIn('outbox-routing');
    const auth = headers({ authorization: `Session ${user.token}` });
    await confirmEmail(auth, user.userId, 'confirmed@example.com');

    const expired = await insertItem(owner, user.userId, {
      expires_at: new Date(Date.now() - 3_600_000),
    });
    const hidden = await insertItem(owner, user.userId, { status: 'UNDER_REVIEW' });
    const removed = await insertItem(owner, user.userId, {
      status: 'REMOVED_BY_ADMIN',
      removal_reason: 'SPAM',
      ended_at: new Date(),
      contact_links: null,
    });

    await clearOutbox();
    await owner.query(
      `INSERT INTO outbox (topic, payload) VALUES
         ('EMAIL_EXPIRY_REMINDER', $1),
         ('EMAIL_LISTING_HIDDEN', $2),
         ('EMAIL_LISTING_REMOVED', $3),
         ('EMAIL_WELCOME', $4)`,
      [{ itemId: expired }, { itemId: hidden }, { itemId: removed }, { userId: user.userId }],
    );
    await app.get(OutboxService).processBatch();

    const byKind = new Map(sender.sent.map((m) => [m.kind, m.to]));
    expect(byKind.get('EXPIRY_REMINDER')).toBe('confirmed@example.com');
    expect(byKind.get('LISTING_HIDDEN')).toBe('confirmed@example.com');
    expect(byKind.get('LISTING_REMOVED')).toBe('confirmed@example.com');
    expect(byKind.get('WELCOME')).toBe(user.email);

    // Pending change does not reroute listing notifications before verification.
    await clearOutbox();
    await app.inject({
      method: 'POST',
      url: '/v1/me/notification-email',
      headers: auth,
      payload: { email: 'pending-new@example.com' },
    });
    await owner.query(`DELETE FROM outbox`);
    await owner.query(
      `INSERT INTO outbox (topic, payload) VALUES ('EMAIL_LISTING_HIDDEN', $1)`,
      [{ itemId: hidden }],
    );
    await app.get(OutboxService).processBatch();
    expect(sender.sent.map((m) => ({ kind: m.kind, to: m.to }))).toEqual([
      { kind: 'LISTING_HIDDEN', to: 'confirmed@example.com' },
    ]);

    // Email preferences still suppress notifications to the confirmed address.
    await clearOutbox();
    await app.inject({
      method: 'PATCH',
      url: '/v1/me/email-preferences',
      headers: auth,
      payload: { expiryReminders: false },
    });
    await owner.query(
      `INSERT INTO outbox (topic, payload) VALUES ('EMAIL_EXPIRY_REMINDER', $1)`,
      [{ itemId: expired }],
    );
    await app.get(OutboxService).processBatch();
    expect(sender.sent).toHaveLength(0);

    // DELETE switches listing notifications back to the Google address.
    await clearOutbox();
    await app.inject({ method: 'DELETE', url: '/v1/me/notification-email', headers: auth });
    await owner.query(
      `INSERT INTO outbox (topic, payload) VALUES ('EMAIL_LISTING_HIDDEN', $1)`,
      [{ itemId: hidden }],
    );
    await app.get(OutboxService).processBatch();
    expect(sender.sent.map((m) => ({ kind: m.kind, to: m.to }))).toEqual([
      { kind: 'LISTING_HIDDEN', to: user.email },
    ]);
  });
});
