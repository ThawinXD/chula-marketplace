import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Config } from '../../common/config.ts';
import { EmailVerificationCodes } from './email-verification-code.ts';

const SECRET = 'test-secret-for-email-verification-codes-0123456789';

describe('EmailVerificationCodes', () => {
  it('returns the same 6-digit zero-padded code for the same ID across 1,000 random UUIDs', () => {
    const codes = new EmailVerificationCodes({ EMAIL_UNSUBSCRIBE_SECRET: SECRET } as Config);
    const id = randomUUID();
    const first = codes.codeFor(id);
    expect(codes.codeFor(id)).toBe(first);

    for (let i = 0; i < 1_000; i++) {
      const candidate = codes.codeFor(randomUUID());
      expect(candidate).toMatch(/^\d{6}$/);
    }
  });

  it('matches only the verification ID code and rejects invalid inputs', () => {
    const codes = new EmailVerificationCodes({ EMAIL_UNSUBSCRIBE_SECRET: SECRET } as Config);
    const id = randomUUID();
    const code = codes.codeFor(id);

    let otherId = randomUUID();
    while (codes.codeFor(otherId) === code) {
      otherId = randomUUID();
    }

    expect(codes.matches(id, code)).toBe(true);
    expect(codes.matches(id, codes.codeFor(otherId))).toBe(false);
    expect(codes.matches(id, '')).toBe(false);
    expect(codes.matches(id, '12345')).toBe(false);
    expect(codes.matches(id, '1234567')).toBe(false);
    expect(codes.matches(id, '๑๒๓๔๕๖')).toBe(false);
  });

  it('agrees across two instances with the same secret', () => {
    const first = new EmailVerificationCodes({ EMAIL_UNSUBSCRIBE_SECRET: SECRET } as Config);
    const second = new EmailVerificationCodes({ EMAIL_UNSUBSCRIBE_SECRET: SECRET } as Config);
    const id = randomUUID();
    const code = first.codeFor(id);
    expect(second.codeFor(id)).toBe(code);
    expect(second.matches(id, code)).toBe(true);
  });

  it('uses a shared process fallback key when no secret is configured', () => {
    const first = new EmailVerificationCodes({ EMAIL_UNSUBSCRIBE_SECRET: undefined } as Config);
    const second = new EmailVerificationCodes({ EMAIL_UNSUBSCRIBE_SECRET: undefined } as Config);
    const id = randomUUID();
    const code = first.codeFor(id);
    expect(code).toMatch(/^\d{6}$/);
    expect(second.codeFor(id)).toBe(code);
    expect(second.matches(id, code)).toBe(true);
  });
});
