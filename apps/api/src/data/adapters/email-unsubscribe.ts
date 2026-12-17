import { createHmac, timingSafeEqual } from 'node:crypto';
import type { EmailCategory } from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Config } from '../../common/config.ts';
import { CONFIG } from '../../common/tokens.ts';

/**
 * Signed one-click unsubscribe links.
 *
 * The token is base64url(HMAC-SHA256(secret, `${userId}:${category}`)). It never expires and can
 * only turn one category off for one user, so a leaked link can do no more than that. Rotating
 * EMAIL_UNSUBSCRIBE_SECRET breaks the links in emails already sent.
 */
export interface UnsubscribeUrls {
  /** The web app's confirmation page (a button that posts the unsubscribe). */
  pageUrl: string;
  /** For the List-Unsubscribe header: the web app accepts a POST here (RFC 8058). */
  oneClickUrl: string;
}

export function signUnsubscribeToken(secret: string, userId: string, category: EmailCategory): string {
  return createHmac('sha256', secret).update(`${userId}:${category}`).digest('base64url');
}

/** Compares in constant time; any token of the wrong length or encoding is simply refused. */
export function verifyUnsubscribeToken(
  secret: string,
  userId: string,
  category: EmailCategory,
  token: string,
): boolean {
  const expected = Buffer.from(signUnsubscribeToken(secret, userId, category), 'utf8');
  const given = Buffer.from(token, 'utf8');
  if (given.length !== expected.length) return false;
  return timingSafeEqual(given, expected);
}

export function buildUnsubscribeUrls(
  webBaseUrl: string,
  secret: string,
  userId: string,
  category: EmailCategory,
): UnsubscribeUrls {
  const base = webBaseUrl.replace(/\/+$/, '');
  const query = new URLSearchParams({
    u: userId,
    c: category,
    t: signUnsubscribeToken(secret, userId, category),
  }).toString();
  return {
    pageUrl: `${base}/email/unsubscribe?${query}`,
    oneClickUrl: `${base}/api/email/unsubscribe?${query}`,
  };
}

/** The links and checks above, with the secret and web origin from the configuration. */
@Injectable()
export class EmailUnsubscribeLinks {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  /** False when no secret is configured (console and noop providers): no links were ever signed. */
  get enabled(): boolean {
    return Boolean(this.config.EMAIL_UNSUBSCRIBE_SECRET);
  }

  unsubscribeToken(userId: string, category: EmailCategory): string {
    return signUnsubscribeToken(this.secret(), userId, category);
  }

  unsubscribeUrls(userId: string, category: EmailCategory): UnsubscribeUrls {
    return buildUnsubscribeUrls(this.config.WEB_BASE_URL, this.secret(), userId, category);
  }

  verify(userId: string, category: EmailCategory, token: string): boolean {
    const secret = this.config.EMAIL_UNSUBSCRIBE_SECRET;
    if (!secret) return false;
    return verifyUnsubscribeToken(secret, userId, category, token);
  }

  private secret(): string {
    const secret = this.config.EMAIL_UNSUBSCRIBE_SECRET;
    if (!secret) throw new Error('EMAIL_UNSUBSCRIBE_SECRET is not set');
    return secret;
  }
}
