import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../../common/config.ts';
import {
  EmailUnsubscribeLinks,
  signUnsubscribeToken,
  verifyUnsubscribeToken,
} from './email-unsubscribe.ts';

const timingSafeEqual = vi.hoisted(() => ({ calls: 0 }));
vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return {
    ...actual,
    timingSafeEqual: (a: NodeJS.ArrayBufferView, b: NodeJS.ArrayBufferView) => {
      timingSafeEqual.calls++;
      return actual.timingSafeEqual(a, b);
    },
  };
});

const SECRET = 'a'.repeat(32) + '-unsubscribe-test-secret';
const USER = '0b9a3c55-0000-4000-8000-0000000000aa';
const OTHER_USER = '0b9a3c55-0000-4000-8000-0000000000bb';

describe('unsubscribe tokens', () => {
  it('is base64url(HMAC-SHA256(secret, "userId:category"))', () => {
    const expected = createHmac('sha256', SECRET).update(`${USER}:expiry`).digest('base64url');
    expect(signUnsubscribeToken(SECRET, USER, 'expiry')).toBe(expected);
    expect(expected).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('accepts the token signed for the same user and category, comparing in constant time', () => {
    const token = signUnsubscribeToken(SECRET, USER, 'moderation');
    const before = timingSafeEqual.calls;
    expect(verifyUnsubscribeToken(SECRET, USER, 'moderation', token)).toBe(true);
    expect(timingSafeEqual.calls).toBe(before + 1);
  });

  it('refuses a token for another user, another category, another secret, or a tampered one', () => {
    const token = signUnsubscribeToken(SECRET, USER, 'expiry');
    expect(verifyUnsubscribeToken(SECRET, OTHER_USER, 'expiry', token)).toBe(false);
    expect(verifyUnsubscribeToken(SECRET, USER, 'moderation', token)).toBe(false);
    expect(verifyUnsubscribeToken('b'.repeat(40), USER, 'expiry', token)).toBe(false);
    const flipped = (token[0] === 'A' ? 'B' : 'A') + token.slice(1);
    expect(verifyUnsubscribeToken(SECRET, USER, 'expiry', flipped)).toBe(false);
  });

  it('refuses tokens of the wrong length or with non-ASCII characters without throwing', () => {
    const token = signUnsubscribeToken(SECRET, USER, 'expiry');
    expect(verifyUnsubscribeToken(SECRET, USER, 'expiry', token.slice(0, -1))).toBe(false);
    expect(verifyUnsubscribeToken(SECRET, USER, 'expiry', `${token}A`)).toBe(false);
    expect(verifyUnsubscribeToken(SECRET, USER, 'expiry', '')).toBe(false);
    expect(verifyUnsubscribeToken(SECRET, USER, 'expiry', 'ก'.repeat(15))).toBe(false);
  });
});

describe('EmailUnsubscribeLinks', () => {
  const config = { EMAIL_UNSUBSCRIBE_SECRET: SECRET, WEB_BASE_URL: 'https://market.example.test/' } as Config;

  it('signs, verifies and builds both URLs with the configured secret and origin', () => {
    const links = new EmailUnsubscribeLinks(config);
    expect(links.enabled).toBe(true);
    const token = links.unsubscribeToken(USER, 'expiry');
    expect(token).toBe(signUnsubscribeToken(SECRET, USER, 'expiry'));
    expect(links.verify(USER, 'expiry', token)).toBe(true);
    expect(links.verify(USER, 'moderation', token)).toBe(false);
    const query = `u=${USER}&c=expiry&t=${token}`;
    expect(links.unsubscribeUrls(USER, 'expiry')).toEqual({
      pageUrl: `https://market.example.test/email/unsubscribe?${query}`,
      oneClickUrl: `https://market.example.test/api/email/unsubscribe?${query}`,
    });
  });

  it('refuses every token, and signs nothing, when no secret is configured', () => {
    const links = new EmailUnsubscribeLinks({ ...config, EMAIL_UNSUBSCRIBE_SECRET: undefined });
    expect(links.enabled).toBe(false);
    expect(links.verify(USER, 'expiry', signUnsubscribeToken(SECRET, USER, 'expiry'))).toBe(false);
    expect(() => links.unsubscribeUrls(USER, 'expiry')).toThrow(/EMAIL_UNSUBSCRIBE_SECRET/);
  });
});
