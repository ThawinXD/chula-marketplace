// Domain limits shared across web and API.
// Live listings per seller and photos per listing are server settings, not constants here: see
// RUNTIME_LIMIT_DEFAULTS below.
export const LIMITS = {
  listingDays: 14,
  graceHours: 72,
  // The most photos any setting may allow; the database refuses a photo position above it.
  imagesPerListingCap: 10,
  uploadMaxBytes: 3 * 1024 * 1024,
  uploadSlotTtlSeconds: 600,
  titleChars: { min: 3, max: 80 },
  descriptionMaxChars: 2000,
  priceThb: { min: 0, max: 1_000_000 },
  tagsPerListing: 5,
  tagMaxChars: 30,
  endedRetentionDays: 90,
  reportsToAutoHide: 3,
  reporterMinAccountAgeDays: 7,
  sessionTouchIntervalSeconds: 300,
  recentLoginForErasureMinutes: 15,
  publicNameGivenMaxChars: 30,
  customNameMaxChars: 20,
  avatarPx: 256,
  ogTitleMaxChars: 60,
  announcementMaxChars: 120,
  announcementLinkMaxChars: 200,
  announcementMaxDays: 30,
  reportDetailsMaxChars: 500,
  takedownReferenceMaxChars: 120,
  browseQueryMaxChars: 100,
  browseDefaultLimit: 24,
  browseMaxLimit: 48,
  browseMaxPage: 1000,
  suggestionMaxLimit: 4,
  // Search-box suggestions: a word or tag is offered once this many different sellers use it on
  // live listings. 1 while the site is small (titles are public anyway, and handle/link/ID-shaped
  // text is filtered out); raise it once there are many listings, to keep one seller's odd word off.
  searchSuggestionMinSellers: 1,
  searchSuggestionsMax: 300,
  searchSuggestionsShown: 8,
  searchSuggestionWordChars: { min: 2, max: 30 },
  accessLogMaxRangeDays: 31,
  viewDedupCacheMaxEntries: 100_000,
  emailMaxChars: 254,
  emailCodeTtlMinutes: 10,
  emailCodeMaxAttempts: 5,
  emailCodeResendSeconds: 60,
  notificationsShown: 50,
  notificationRetentionDays: 90,
} as const;

/**
 * Limits the API reads from its environment (MAX_ACTIVE_LISTINGS, IMAGES_PER_LISTING_MIN,
 * IMAGES_PER_LISTING_MAX) and sends to the web app in GET /meta `limits`.
 */
export interface RuntimeLimits {
  maxActiveListings: number;
  imagesPerListing: { min: number; max: number };
  /** Photos uploaded but not yet in a listing, per user over 24 hours: two listings' worth. */
  maxUnpublishedUploads: number;
}

export function maxUnpublishedUploadsFor(imagesPerListingMax: number): number {
  return imagesPerListingMax * 2;
}

/** The values used when a setting is missing. */
export const RUNTIME_LIMIT_DEFAULTS: RuntimeLimits = {
  maxActiveListings: 5,
  imagesPerListing: { min: 1, max: 3 },
  maxUnpublishedUploads: maxUnpublishedUploadsFor(3),
};

export type RateLimitScope = 'global' | 'ip' | 'user' | 'ip_item';

export interface RateLimitRule {
  readonly points: number;
  readonly duration: number; // seconds
  readonly scope: RateLimitScope;
}

// Single source of truth for both the API's in-memory rate limiters and web error messages.
export const RATE_LIMITS = {
  global: { points: 50, duration: 1, scope: 'global' },
  login: { points: 10, duration: 600, scope: 'ip' },
  search: { points: 60, duration: 60, scope: 'ip' },
  detail: { points: 120, duration: 60, scope: 'ip' },
  views: { points: 1, duration: 86_400, scope: 'ip_item' },
  uploads: { points: 20, duration: 3_600, scope: 'user' },
  publish: { points: 10, duration: 86_400, scope: 'user' },
  edits: { points: 30, duration: 86_400, scope: 'user' },
  contact: { points: 30, duration: 86_400, scope: 'user' },
  reports: { points: 10, duration: 86_400, scope: 'user' },
  export: { points: 3, duration: 86_400, scope: 'user' },
  profile: { points: 10, duration: 86_400, scope: 'user' },
  // One-click unsubscribes are posted by mail providers' servers as well as browsers, so it is per IP
  // and generous; a wrong token is refused anyway.
  unsubscribe: { points: 30, duration: 600, scope: 'ip' },
  emailCode: { points: 5, duration: 86_400, scope: 'user' },
  // The wait between two code requests. It outlives the pending change, so cancelling or using up
  // the tries doesn't skip it.
  emailCodeWait: { points: 1, duration: LIMITS.emailCodeResendSeconds, scope: 'user' },
  // Wrong codes per day over all requests: 5 codes of 5 tries each. Without it, codes requested
  // again and again could be guessed for an address the user doesn't own.
  emailCodeGuess: { points: 25, duration: 86_400, scope: 'user' },
} as const satisfies Record<string, RateLimitRule>;

export type RateBucketName = keyof typeof RATE_LIMITS;

export type IpRateBucket = {
  [K in RateBucketName]: (typeof RATE_LIMITS)[K]['scope'] extends 'ip' ? K : never;
}[RateBucketName];

export type UserRateBucket = {
  [K in RateBucketName]: (typeof RATE_LIMITS)[K]['scope'] extends 'user' ? K : never;
}[RateBucketName];

export const IP_RATE_BUCKETS: ReadonlySet<RateBucketName> = new Set<RateBucketName>(
  (Object.keys(RATE_LIMITS) as RateBucketName[]).filter((k) => RATE_LIMITS[k].scope === 'ip'),
);

export const USER_RATE_BUCKETS: ReadonlySet<RateBucketName> = new Set<RateBucketName>(
  (Object.keys(RATE_LIMITS) as RateBucketName[]).filter((k) => RATE_LIMITS[k].scope === 'user'),
);
