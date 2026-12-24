import { Writable } from 'node:stream';
import pino from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../../common/config.ts';
import { ConsoleEmailSender, PermanentEmailError, type EmailMessage } from './email.adapter.ts';
import { verifyUnsubscribeToken } from './email-unsubscribe.ts';
import { RESEND_SEND_URL, ResendEmailSender } from './resend-email.adapter.ts';

const RECIPIENT = 'seller.private@student.chula.ac.th';
const API_KEY = 're_test_not_a_real_key';
const SELLER_ID = '0b9a3c55-0000-4000-8000-0000000000bb';
const UNSUBSCRIBE_SECRET = 'unsubscribe-secret-for-tests-only-0123456789';

const message: EmailMessage = {
  kind: 'LISTING_HIDDEN',
  to: RECIPIENT,
  recipientName: 'ณัฐ',
  userId: SELLER_ID,
  category: 'moderation',
  itemId: '7b0c8f1e-0000-4000-8000-000000000002',
  title: 'โต๊ะพับญี่ปุ่น',
  priceThb: 180,
};

const config = {
  EMAIL_PROVIDER: 'resend',
  EMAIL_API_KEY: API_KEY,
  EMAIL_FROM: 'ตลาดหอ <no-reply@mail.example.test>',
  EMAIL_UNSUBSCRIBE_SECRET: UNSUBSCRIBE_SECRET,
  WEB_BASE_URL: 'https://market.example.test',
} as Config;

function sentBody(fetchMock: ReturnType<typeof stubFetch>): Record<string, unknown> {
  return JSON.parse(fetchMock.mock.calls[0]![1]?.body as string) as Record<string, unknown>;
}

/** A real pino logger writing into a string, so the tests can check nothing personal is logged. */
function capturingLogger() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      lines.push(String(chunk));
      cb();
    },
  });
  return { logger: pino({ level: 'trace' }, stream), output: () => lines.join('') };
}

function stubFetch(impl: (url: string, init: RequestInit) => Promise<Response>) {
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) =>
    impl(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, init ?? {}),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** An error body as Resend sends it, echoing the recipient in its message. */
function resendError(status: number, name: string): Response {
  return json(status, { statusCode: status, name, message: `Invalid \`to\` field: ${RECIPIENT}` });
}

async function caught(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }
  throw new Error('expected the promise to reject');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('ResendEmailSender', () => {
  it('posts the rendered email to Resend with the key, the idempotency key and a timeout', async () => {
    const fetchMock = stubFetch(async () => json(200, { id: 'email-id-1' }));
    const { logger, output } = capturingLogger();

    await new ResendEmailSender(config, logger).send(message, { idempotencyKey: 'outbox-42' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(RESEND_SEND_URL);
    expect(RESEND_SEND_URL).toBe('https://api.resend.com/emails');
    expect(init?.method).toBe('POST');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(init?.headers).toEqual({
      Authorization: `Bearer ${API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': 'outbox-42',
    });
    expect(typeof init?.body).toBe('string');
    const body = JSON.parse(init?.body as string) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['from', 'headers', 'html', 'subject', 'text', 'to']);
    expect(body['from']).toBe('ตลาดหอ <no-reply@mail.example.test>');
    expect(body['to']).toEqual([RECIPIENT]);
    expect(body['subject']).toBe('ประกาศ “โต๊ะพับญี่ปุ่น” ถูกซ่อนชั่วคราว');
    expect(String(body['html'])).toContain('href="https://market.example.test/me/listings"');
    expect(String(body['text'])).toContain('สวัสดี คุณณัฐ');

    expect(output()).toContain('email-id-1');
    expect(output()).not.toContain(RECIPIENT);
    expect(output()).not.toContain(API_KEY);
  });

  it('logs the account ID for a welcome email, never its address or name', async () => {
    stubFetch(async () => json(200, { id: 'email-id-welcome' }));
    const { logger, output } = capturingLogger();
    await new ResendEmailSender(config, logger).send({
      kind: 'WELCOME',
      to: RECIPIENT,
      recipientName: 'ณัฐ',
      userId: '0b9a3c55-0000-4000-8000-0000000000aa',
      chulaVerified: true,
      maxActiveListings: 5,
      listingDays: 14,
    });
    const logged = JSON.parse(output().trim().split('\n').at(-1)!) as Record<string, unknown>;
    expect(logged).toMatchObject({
      kind: 'WELCOME',
      userId: '0b9a3c55-0000-4000-8000-0000000000aa',
      providerId: 'email-id-welcome',
    });
    expect(logged).not.toHaveProperty('itemId');
    expect(output()).not.toContain(RECIPIENT);
    expect(output()).not.toContain('ณัฐ');
  });

  it('adds one-click List-Unsubscribe headers, signed for the seller and category, to unsubscribable emails', async () => {
    for (const [sample, category] of [
      [message, 'moderation'],
      [
        {
          kind: 'EXPIRY_REMINDER',
          to: RECIPIENT,
          userId: SELLER_ID,
          category: 'expiry',
          itemId: '7b0c8f1e-0000-4000-8000-000000000001',
          title: 'พัดลม',
          priceThb: 100,
          graceEndsAt: new Date('2026-12-08T11:00:00Z'),
          renewUrl: 'https://market.example.test/me/listings?tab=expired',
        },
        'expiry',
      ],
      [
        { ...message, kind: 'LISTING_REMOVED', removalReason: 'SPAM' },
        'moderation',
      ],
    ] as const) {
      const fetchMock = stubFetch(async () => json(200, { id: 'email-id-3' }));
      await new ResendEmailSender(config, pino({ level: 'silent' })).send(sample as EmailMessage);
      const headers = sentBody(fetchMock)['headers'] as Record<string, string>;
      expect(Object.keys(headers).sort()).toEqual(['List-Unsubscribe', 'List-Unsubscribe-Post']);
      expect(headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
      const match = /^<(.+)>$/.exec(headers['List-Unsubscribe']!);
      expect(match).not.toBeNull();
      const url = new URL(match![1]!);
      expect(url.origin + url.pathname).toBe('https://market.example.test/api/email/unsubscribe');
      expect(url.searchParams.get('u')).toBe(SELLER_ID);
      expect(url.searchParams.get('c')).toBe(category);
      expect(verifyUnsubscribeToken(UNSUBSCRIBE_SECRET, SELLER_ID, category, url.searchParams.get('t')!)).toBe(true);
      // The body links to the confirmation page, not the one-click URL.
      expect(String(sentBody(fetchMock)['html'])).toContain('https://market.example.test/email/unsubscribe?u=');
      vi.unstubAllGlobals();
    }
  });

  it('sends no List-Unsubscribe header with the welcome email', async () => {
    const fetchMock = stubFetch(async () => json(200, { id: 'email-id-4' }));
    await new ResendEmailSender(config, pino({ level: 'silent' })).send({
      kind: 'WELCOME',
      to: RECIPIENT,
      userId: SELLER_ID,
      chulaVerified: false,
      maxActiveListings: 5,
      listingDays: 14,
    });
    expect(sentBody(fetchMock)).not.toHaveProperty('headers');
  });

  it('sends ADDRESS_CODE without List-Unsubscribe and logs neither the code nor the address', async () => {
    const fetchMock = stubFetch(async () => json(200, { id: 'email-id-code' }));
    const { logger, output } = capturingLogger();
    await new ResendEmailSender(config, logger).send({
      kind: 'ADDRESS_CODE',
      to: RECIPIENT,
      userId: SELLER_ID,
      code: '123456',
      expiresAt: new Date('2026-12-08T11:00:00Z'),
    });

    expect(sentBody(fetchMock)).not.toHaveProperty('headers');
    const logged = JSON.parse(output().trim().split('\n').at(-1)!) as Record<string, unknown>;
    expect(logged).toMatchObject({
      kind: 'ADDRESS_CODE',
      userId: SELLER_ID,
      providerId: 'email-id-code',
    });
    expect(output()).not.toContain('123456');
    expect(output()).not.toContain(RECIPIENT);
  });

  it('sends no Idempotency-Key header when none is given', async () => {
    const fetchMock = stubFetch(async () => json(200, { id: 'email-id-2' }));
    await new ResendEmailSender(config, pino({ level: 'silent' })).send(message);
    expect(fetchMock.mock.calls[0]![1]?.headers).not.toHaveProperty('Idempotency-Key');
  });

  it.each([
    [400, 'validation_error'],
    [422, 'missing_required_field'],
    [409, 'invalid_idempotent_request'],
  ])('treats HTTP %i %s as permanent, without the address in the error', async (status, name) => {
    stubFetch(async () => resendError(status, name));
    const { logger, output } = capturingLogger();
    const error = await caught(new ResendEmailSender(config, logger).send(message));
    expect(error).toBeInstanceOf(PermanentEmailError);
    expect((error as PermanentEmailError).status).toBe(status);
    expect((error as PermanentEmailError).providerError).toBe(name);
    expect(error.message).toBe(`Email provider rejected the message (HTTP ${status} ${name})`);
    expect(JSON.stringify(error)).not.toContain(RECIPIENT);
    expect(output()).not.toContain(RECIPIENT);
  });

  it.each([
    [429, 'rate_limit_exceeded'],
    [429, 'daily_quota_exceeded'],
    [401, 'validation_error'],
    [403, 'validation_error'],
    [409, 'concurrent_idempotent_requests'],
    [500, 'application_error'],
    [503, 'service_unavailable'],
  ])('treats HTTP %i %s as retryable, without the address in the error', async (status, name) => {
    stubFetch(async () => resendError(status, name));
    const error = await caught(new ResendEmailSender(config, pino({ level: 'silent' })).send(message));
    expect(error).not.toBeInstanceOf(PermanentEmailError);
    expect(error.message).toBe(`Email provider failed with HTTP ${status} ${name}`);
    expect(error.message).not.toContain(RECIPIENT);
  });

  it('keeps only well-formed provider error names', async () => {
    stubFetch(async () => json(422, { name: RECIPIENT, message: RECIPIENT }));
    const error = await caught(new ResendEmailSender(config, pino({ level: 'silent' })).send(message));
    expect(error).toBeInstanceOf(PermanentEmailError);
    expect(error.message).toBe('Email provider rejected the message (HTTP 422)');
  });

  it('treats a non-JSON error body as a bare status', async () => {
    stubFetch(async () => new Response('<html>Bad gateway</html>', { status: 502 }));
    const error = await caught(new ResendEmailSender(config, pino({ level: 'silent' })).send(message));
    expect(error).not.toBeInstanceOf(PermanentEmailError);
    expect(error.message).toBe('Email provider failed with HTTP 502');
  });

  it('gives up after 10s and reports a retryable error', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    stubFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init.signal;
          if (!signal) return reject(new Error('request was sent without a timeout'));
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        }),
    );
    const outcome = caught(new ResendEmailSender(config, pino({ level: 'silent' })).send(message));
    await vi.advanceTimersByTimeAsync(10_000);
    const error = await outcome;
    expect(error).not.toBeInstanceOf(PermanentEmailError);
    expect(error.message).toBe('Email provider request failed (TimeoutError)');
  });

  it('reports a network failure as retryable, keeping only the error name', async () => {
    stubFetch(async () => {
      throw new TypeError(`fetch failed for ${RECIPIENT}`);
    });
    const error = await caught(new ResendEmailSender(config, pino({ level: 'silent' })).send(message));
    expect(error).not.toBeInstanceOf(PermanentEmailError);
    expect(error.message).toBe('Email provider request failed (TypeError)');
    expect(error.cause).toBeUndefined();
  });

  it('refuses to start without a key, a sender or an unsubscribe secret', () => {
    for (const missing of ['EMAIL_API_KEY', 'EMAIL_FROM', 'EMAIL_UNSUBSCRIBE_SECRET'] as const) {
      expect(() => new ResendEmailSender({ ...config, [missing]: undefined }, pino())).toThrow(
        /EMAIL_API_KEY, EMAIL_FROM and EMAIL_UNSUBSCRIBE_SECRET/,
      );
    }
  });
});

describe('ConsoleEmailSender', () => {
  it('logs the kind and the listing or account ID only', async () => {
    const { logger, output } = capturingLogger();
    const sender = new ConsoleEmailSender(logger);
    await sender.send(message);
    await sender.send({
      kind: 'WELCOME',
      to: RECIPIENT,
      recipientName: 'ณัฐ',
      userId: '0b9a3c55-0000-4000-8000-0000000000aa',
      chulaVerified: false,
      maxActiveListings: 5,
      listingDays: 14,
    });
    const [hidden, welcome] = output()
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(hidden).toMatchObject({ kind: 'LISTING_HIDDEN', itemId: '7b0c8f1e-0000-4000-8000-000000000002' });
    expect(welcome).toMatchObject({ kind: 'WELCOME', userId: '0b9a3c55-0000-4000-8000-0000000000aa' });
    expect(welcome).not.toHaveProperty('itemId');
    expect(output()).not.toContain(RECIPIENT);
  });

  it('omits ADDRESS_CODE by default and logs only the code when logCodes is enabled', async () => {
    const codeMessage: EmailMessage = {
      kind: 'ADDRESS_CODE',
      to: RECIPIENT,
      userId: SELLER_ID,
      code: '123456',
      expiresAt: new Date('2026-12-08T11:00:00Z'),
    };

    const quiet = capturingLogger();
    await new ConsoleEmailSender(quiet.logger).send(codeMessage);
    const quietLine = JSON.parse(quiet.output().trim()) as Record<string, unknown>;
    expect(quietLine).toMatchObject({ kind: 'ADDRESS_CODE', userId: SELLER_ID });
    expect(quietLine).not.toHaveProperty('code');
    expect(quiet.output()).not.toContain('123456');
    expect(quiet.output()).not.toContain(RECIPIENT);

    const dev = capturingLogger();
    await new ConsoleEmailSender(dev.logger, true).send(codeMessage);
    const devLine = JSON.parse(dev.output().trim()) as Record<string, unknown>;
    expect(devLine).toMatchObject({ kind: 'ADDRESS_CODE', userId: SELLER_ID, code: '123456' });
    expect(dev.output()).not.toContain(RECIPIENT);
  });
});
