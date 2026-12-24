import { LIMITS, RATE_LIMITS, type RateBucketName } from '@chula-marketplace/shared';
import { RateLimiterMemory } from 'rate-limiter-flexible';

export type Limiters = Record<Exclude<RateBucketName, 'views'>, RateLimiterMemory>;

/**
 * Builds in-memory rate limiters directly from RATE_LIMITS in @chula-marketplace/shared
 * so server limits and user-facing error messages never drift apart.
 */
export function createLimiters(): Limiters {
  return {
    global: new RateLimiterMemory({
      keyPrefix: 'global',
      points: RATE_LIMITS.global.points,
      duration: RATE_LIMITS.global.duration,
    }),
    login: new RateLimiterMemory({
      keyPrefix: 'login',
      points: RATE_LIMITS.login.points,
      duration: RATE_LIMITS.login.duration,
    }),
    search: new RateLimiterMemory({
      keyPrefix: 'search',
      points: RATE_LIMITS.search.points,
      duration: RATE_LIMITS.search.duration,
    }),
    detail: new RateLimiterMemory({
      keyPrefix: 'detail',
      points: RATE_LIMITS.detail.points,
      duration: RATE_LIMITS.detail.duration,
    }),
    uploads: new RateLimiterMemory({
      keyPrefix: 'uploads',
      points: RATE_LIMITS.uploads.points,
      duration: RATE_LIMITS.uploads.duration,
    }),
    publish: new RateLimiterMemory({
      keyPrefix: 'publish',
      points: RATE_LIMITS.publish.points,
      duration: RATE_LIMITS.publish.duration,
    }),
    edits: new RateLimiterMemory({
      keyPrefix: 'edits',
      points: RATE_LIMITS.edits.points,
      duration: RATE_LIMITS.edits.duration,
    }),
    contact: new RateLimiterMemory({
      keyPrefix: 'contact',
      points: RATE_LIMITS.contact.points,
      duration: RATE_LIMITS.contact.duration,
    }),
    reports: new RateLimiterMemory({
      keyPrefix: 'reports',
      points: RATE_LIMITS.reports.points,
      duration: RATE_LIMITS.reports.duration,
    }),
    export: new RateLimiterMemory({
      keyPrefix: 'export',
      points: RATE_LIMITS.export.points,
      duration: RATE_LIMITS.export.duration,
    }),
    profile: new RateLimiterMemory({
      keyPrefix: 'profile',
      points: RATE_LIMITS.profile.points,
      duration: RATE_LIMITS.profile.duration,
    }),
    unsubscribe: new RateLimiterMemory({
      keyPrefix: 'unsubscribe',
      points: RATE_LIMITS.unsubscribe.points,
      duration: RATE_LIMITS.unsubscribe.duration,
    }),
    emailCode: new RateLimiterMemory({
      keyPrefix: 'emailCode',
      points: RATE_LIMITS.emailCode.points,
      duration: RATE_LIMITS.emailCode.duration,
    }),
    emailCodeWait: new RateLimiterMemory({
      keyPrefix: 'emailCodeWait',
      points: RATE_LIMITS.emailCodeWait.points,
      duration: RATE_LIMITS.emailCodeWait.duration,
    }),
    emailCodeGuess: new RateLimiterMemory({
      keyPrefix: 'emailCodeGuess',
      points: RATE_LIMITS.emailCodeGuess.points,
      duration: RATE_LIMITS.emailCodeGuess.duration,
    }),
  };
}

/**
 * Bounded LRU set for daily view deduplication (`ip:itemId:day`).
 */
export class ViewDeduplicator {
  private readonly seen = new Set<string>();
  private readonly maxEntries: number;

  constructor(maxEntries: number = LIMITS.viewDedupCacheMaxEntries) {
    this.maxEntries = maxEntries;
  }

  /** Returns true if this key has not been seen yet, recording it. */
  recordIfNew(key: string): boolean {
    if (this.seen.has(key)) {
      // Refresh recency order
      this.seen.delete(key);
      this.seen.add(key);
      return false;
    }
    if (this.seen.size >= this.maxEntries) {
      const oldest = this.seen.values().next().value;
      if (oldest !== undefined) this.seen.delete(oldest);
    }
    this.seen.add(key);
    return true;
  }
}
