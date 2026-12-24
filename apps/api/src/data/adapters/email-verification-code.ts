import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Config } from '../../common/config.ts';
import { CONFIG } from '../../common/tokens.ts';

// Process-wide fallback key for local development when EMAIL_UNSUBSCRIBE_SECRET is unset.
const FALLBACK_KEY = randomBytes(32);

@Injectable()
export class EmailVerificationCodes {
  private readonly key: string | Buffer;

  constructor(@Inject(CONFIG) config: Config) {
    this.key = config.EMAIL_UNSUBSCRIBE_SECRET ?? FALLBACK_KEY;
  }

  /** Always returns a 6-digit zero-padded code derived from the verification ID. */
  codeFor(verificationId: string): string {
    // The "email-code:" prefix keeps these apart from the unsubscribe tokens made with the same secret.
    const digest = createHmac('sha256', this.key)
      .update(`email-code:${verificationId}`)
      .digest();
    return String(digest.readUIntBE(0, 6) % 1_000_000).padStart(6, '0');
  }

  /** Constant-time check; any string of wrong byte length is refused without throwing. */
  matches(verificationId: string, code: string): boolean {
    const expected = Buffer.from(this.codeFor(verificationId), 'utf8');
    const given = Buffer.from(code, 'utf8');
    if (given.length !== expected.length) return false;
    return timingSafeEqual(given, expected);
  }
}
