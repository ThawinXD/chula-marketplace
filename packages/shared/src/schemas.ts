import { z } from 'zod';
import type { ContactLinks } from './contacts.ts';
import {
  ACCESS_LOG_PURPOSES,
  ANNOUNCEMENT_TONES,
  BROWSE_PURPOSES,
  BROWSE_SORTS,
  END_OUTCOMES,
  HEALTH_STATUSES,
  ITEM_PHASES,
  LEGAL_HOLD_REASONS,
  LEGAL_HOLD_RELEASE_REASONS,
  PROFILE_RESET_REASONS,
  REPORT_REASONS,
  SELLER_TABS,
  TAKEDOWN_CHANNELS,
  TAKEDOWN_GROUNDS,
  TAKEDOWN_REJECT_REASONS,
  TAKEDOWN_REQUESTERS,
  UPLOAD_CONTENT_TYPES,
  USER_STATUSES,
  type AnnouncementPhase,
  type AnnouncementTone,
  type HealthStatus,
  type ItemStatus,
  type LegalHoldReason,
  type NotificationKind,
  type Phase,
  type PurgeStatus,
  type RemovalReason,
  type ReportReason,
  type ReportStatus,
  type TakedownChannel,
  type TakedownGrounds,
  type TakedownRejectReason,
  type TakedownRequester,
  type TakedownStatus,
  type UserRole,
  type UserStatus,
} from './enums.ts';
import { LIMITS } from './limits.ts';
import {
  cleanMultiline,
  cleanSingleLine,
  codePointLength,
  hasDisallowedTakedownPii,
  normalizeAnnouncementLinkUrl,
} from './text.ts';

// ---------------------------------------------------------------------------
// Reusable parameter & primitive schemas
// ---------------------------------------------------------------------------

export const UuidSchema = z.uuid();

export const IdParamsSchema = z.object({ id: UuidSchema });
export type IdParams = z.infer<typeof IdParamsSchema>;

export const UploadIdParamsSchema = z.object({ uploadId: UuidSchema });
export type UploadIdParams = z.infer<typeof UploadIdParamsSchema>;

const IsoDatetimeSchema = z.iso.datetime({ offset: true });

export const RawContactLinksSchema = z.object({
  line: z.string().max(300).optional(),
  instagram: z.string().max(300).optional(),
  facebook: z.string().max(300).optional(),
});

// ---------------------------------------------------------------------------
// Auth & Sessions
// ---------------------------------------------------------------------------

export const GoogleAuthRequestSchema = z.object({
  idToken: z.string().min(1),
  nonce: z.string().min(1),
  reauth: z.boolean().optional(),
});
export type GoogleAuthRequest = z.infer<typeof GoogleAuthRequestSchema>;

export interface AuthUserSummary {
  id: string;
  role: UserRole;
  isChulaVerified: boolean;
  createdAt: string;
}

export interface AuthLoginResponse {
  sessionToken: string;
  user: AuthUserSummary;
  needsPolicyAck: boolean;
}

export interface SessionInfo {
  id: string;
  createdIp: string;
  lastIp: string;
  userAgent: string | null;
  lastActiveAt: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

// ---------------------------------------------------------------------------
// Profile, Me & Privacy
// ---------------------------------------------------------------------------

export interface Profile {
  publicName: string | null;
  customName: string | null;
  avatarUrl: string | null;
  defaultDormBuildingId: number | null;
  defaultContactLinks: ContactLinks | null;
  isChulaVerified: boolean;
}

export interface Quota {
  live: number;
  max: number;
}

export interface AckedPolicyVersions {
  tos: string | null;
  privacy: string | null;
}

/**
 * Downloads of "my data" left in the current window of the `export` rate limit
 * (`RATE_LIMITS.export`: 3 per 24 hours from the first download).
 * `retryAfterSec` is set only when `left` is 0: the seconds until the window resets.
 */
export interface DataExportAllowance {
  left: number;
  max: number;
  retryAfterSec: number | null;
}

export interface MeResponse {
  id: string;
  role: UserRole;
  /** Owner-only Google email & full name; never exposed on public or admin responses. */
  email: string | null;
  displayName: string | null;
  profile: Profile;
  quota: Quota;
  dataExport: DataExportAllowance;
  emailPreferences: EmailPreferences;
  notificationEmail: NotificationEmailState;
  unreadNotifications: number;
  needsPolicyAck: boolean;
  ackedPolicyVersions: AckedPolicyVersions;
}

/**
 * Which optional emails a user gets. Both default to on. The welcome email is sent once at sign-up
 * and isn't covered.
 * - expiryReminders: "your listing expired, renew within 3 days".
 * - moderationNotices: "your listing was hidden for review" and "removed by an admin".
 */
export interface EmailPreferences {
  expiryReminders: boolean;
  moderationNotices: boolean;
}

/** The categories a one-click unsubscribe link can turn off; each maps to one preference. */
export const EMAIL_CATEGORIES = ['expiry', 'moderation'] as const;
export type EmailCategory = (typeof EMAIL_CATEGORIES)[number];

export const EMAIL_CATEGORY_PREFERENCE: Readonly<Record<EmailCategory, keyof EmailPreferences>> = {
  expiry: 'expiryReminders',
  moderation: 'moderationNotices',
};

/** PATCH /me/email-preferences (signed-in). Returns `{ emailPreferences }`. */
export const EmailPreferencesPatchSchema = z
  .object({
    expiryReminders: z.boolean().optional(),
    moderationNotices: z.boolean().optional(),
  })
  .strict()
  .refine((v) => v.expiryReminders !== undefined || v.moderationNotices !== undefined, {
    message: 'At least one field must be provided',
  });
export type EmailPreferencesPatch = z.infer<typeof EmailPreferencesPatchSchema>;

/**
 * POST /email/unsubscribe (public; reached from the link in an email, no session). `token` is an
 * HMAC the API signed for this user and category; it never expires and only turns the category off.
 * Responds 204, or 403 FORBIDDEN for a token that doesn't match.
 */
export const EmailUnsubscribeRequestSchema = z.object({
  userId: UuidSchema,
  category: z.enum(EMAIL_CATEGORIES),
  token: z.string().min(16).max(128),
});
export type EmailUnsubscribeRequest = z.infer<typeof EmailUnsubscribeRequestSchema>;

export interface NotificationEmailState {
  address: string | null;
  pending: {
    email: string;
    expiresAt: string;
    resendAvailableAt: string;
    sendFailed: boolean;
  } | null;
}

/** POST /me/notification-email (signed-in). */
export const NotificationEmailRequestSchema = z.object({
  email: z.string().trim().toLowerCase().max(LIMITS.emailMaxChars).pipe(z.email()),
});
export type NotificationEmailRequest = z.infer<typeof NotificationEmailRequestSchema>;

/** POST /me/notification-email/verify (signed-in). */
export const NotificationEmailVerifySchema = z.object({
  code: z.string().regex(/^[0-9]{6}$/),
});
export type NotificationEmailVerify = z.infer<typeof NotificationEmailVerifySchema>;

export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  itemId: string;
  itemTitle: string;
  /** The listing's phase now, not when the notice was written. */
  itemPhase: Phase;
  /** When the seller can no longer renew. Set only while itemPhase is GRACE. */
  renewUntil: string | null;
  /** Set only for LISTING_REMOVED. */
  removalReason: RemovalReason | null;
  createdAt: string;
  read: boolean;
}

export interface NotificationsResponse {
  notifications: NotificationItem[];
  unread: number;
}

export interface MarkNotificationsReadResponse {
  unread: number;
}

export const MarkNotificationsReadRequestSchema = z.object({
  ids: z.array(UuidSchema).min(1).max(LIMITS.notificationsShown),
});
export type MarkNotificationsReadRequest = z.infer<typeof MarkNotificationsReadRequestSchema>;

export interface PolicyAckResponse {
  ackedPolicyVersions: { tos: string; privacy: string };
}

export const ProfileUpdateRequestSchema = z
  .object({
    customName: z.string().nullable().optional(),
    defaultDormBuildingId: z.number().int().positive().nullable().optional(),
    defaultContactLinks: RawContactLinksSchema.nullable().optional(),
  })
  .refine(
    (v) =>
      v.customName !== undefined ||
      v.defaultDormBuildingId !== undefined ||
      v.defaultContactLinks !== undefined,
    { message: 'At least one field must be provided' },
  );
export type ProfileUpdateRequest = z.infer<typeof ProfileUpdateRequestSchema>;

export const AvatarRequestSchema = z.object({
  uploadId: UuidSchema,
});
export type AvatarRequest = z.infer<typeof AvatarRequestSchema>;

export const DeleteAccountRequestSchema = z.object({
  confirm: z.literal('DELETE MY ACCOUNT'),
});
export type DeleteAccountRequest = z.infer<typeof DeleteAccountRequestSchema>;

export interface ProfileMutationResponse {
  profile: Profile;
  liveItemIds: string[];
}

export interface DeleteAccountResponse {
  removedItemIds: string[];
}

export interface ReportCreatedResponse {
  id: string;
}

export interface DataExportResponse {
  generatedAt: string;
  profile: {
    email: string | null;
    displayName: string | null;
    publicName: string | null;
    customName: string | null;
    avatarUrl: string | null;
    defaultDormBuildingId: number | null;
    defaultContactLinks: ContactLinks | null;
    isChulaVerified: boolean;
    createdAt: string;
    emailPreferences: EmailPreferences;
    notificationEmail: NotificationEmailState;
  };
  listings: Array<{
    id: string;
    title: string;
    description: string;
    priceThb: number;
    categoryId: number;
    dormBuildingId: number | null;
    status: ItemStatus;
    removalReason: RemovalReason | null;
    contactLinks: ContactLinks | null;
    publishedAt: string;
    expiresAt: string;
    endedAt: string | null;
    createdAt: string;
    images: ItemImageDetail[];
  }>;
  salesHistory: Array<{
    title: string;
    priceThb: number;
    soldAt: string;
  }>;
  sessions: Array<{
    createdAt: string;
    createdIp: string;
    lastIp: string;
    userAgent: string | null;
    revokedAt: string | null;
  }>;
  acknowledgementsAndConsents: Array<{
    type: string;
    recordType: string;
    policyVersion: string;
    itemId: string | null;
    granted: boolean;
    createdAt: string;
  }>;
  reportsFiled: Array<{
    itemId: string;
    reason: ReportReason;
    details: string | null;
    createdAt: string;
  }>;
  accessLog: Array<{
    eventType: string;
    targetId: string | null;
    ipAddress: string | null;
    createdAt: string;
  }>;
  notifications: Array<{
    kind: NotificationKind;
    itemId: string;
    createdAt: string;
    readAt: string | null;
  }>;
}

// ---------------------------------------------------------------------------
// Meta & Health
// ---------------------------------------------------------------------------

export interface Lookup {
  id: number;
  slug: string;
  nameTh: string;
  shortNameTh: string;
  nameEn: string;
}

export interface MetaResponse {
  categories: Lookup[];
  dormBuildings: Lookup[];
  predefinedTags: string[];
  liveCategoryCounts?: Record<string, number>;
  liveTotalCount?: number;
  limits: typeof LIMITS & { maxActiveListings: number };
  policyVersions: { tos: string; privacy: string };
}

/**
 * A word offered under the search box. "word" comes from live listing titles, "tag" from tags on
 * live listings. `sellers` is how many different sellers use it, the ranking key.
 */
export interface SearchSuggestion {
  text: string;
  kind: 'word' | 'tag';
  sellers: number;
}

/** GET /meta/search-suggestions: public, built from live listings only, most-used first. */
export interface SearchSuggestionsResponse {
  suggestions: SearchSuggestion[];
}

export interface HealthResponse {
  status: HealthStatus;
  db: 'ok' | 'down';
  storage: 'ok' | 'down';
  search: 'ok' | 'down';
  outboxBacklog: number;
  oldestOutboxAgeSeconds: number;
  pendingPurges: number;
  stuckPurges: number;
  diskUsedPercent: number;
}

export const HealthStatusSchema = z.enum(HEALTH_STATUSES);

// ---------------------------------------------------------------------------
// Uploads
// ---------------------------------------------------------------------------

export const UploadSlotsRequestSchema = z.object({
  files: z
    .array(
      z.object({
        contentType: z.enum(UPLOAD_CONTENT_TYPES),
        size: z.number().int().min(1).max(LIMITS.uploadMaxBytes),
      }),
    )
    .min(LIMITS.imagesPerListing.min)
    .max(LIMITS.imagesPerListing.max),
});
export type UploadSlotsRequest = z.infer<typeof UploadSlotsRequestSchema>;

export interface UploadSlot {
  uploadId: string;
  url: string;
  fields: Record<string, string>;
  expiresAt: string;
}

export interface UploadSlotsResponse {
  slots: UploadSlot[];
}

// ---------------------------------------------------------------------------
// Items, Browse & Seller Dashboard
// ---------------------------------------------------------------------------

const ListingTitleSchema = z
  .string()
  .transform((v) => cleanSingleLine(v))
  .refine(
    (v) => {
      const len = codePointLength(v);
      return len >= LIMITS.titleChars.min && len <= LIMITS.titleChars.max;
    },
    { message: `Title must be ${LIMITS.titleChars.min}-${LIMITS.titleChars.max} characters` },
  );

const ListingDescriptionSchema = z
  .string()
  .transform((v) => cleanMultiline(v))
  .refine((v) => codePointLength(v) <= LIMITS.descriptionMaxChars, {
    message: `Description must be at most ${LIMITS.descriptionMaxChars} characters`,
  });

const PriceThbSchema = z.number().int().min(LIMITS.priceThb.min).max(LIMITS.priceThb.max);

export const PublishRequestSchema = z.object({
  title: ListingTitleSchema,
  description: ListingDescriptionSchema.default(''),
  priceThb: PriceThbSchema,
  categoryId: z.number().int().positive(),
  dormBuildingId: z.number().int().positive().nullable(),
  tags: z.array(z.string()).max(LIMITS.tagsPerListing).default([]),
  contactLinks: RawContactLinksSchema,
  uploadIds: z
    .array(UuidSchema)
    .min(LIMITS.imagesPerListing.min)
    .max(LIMITS.imagesPerListing.max)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'Duplicate upload IDs' }),
  contactVisibilityAck: z.literal(true),
  saveContactsAsDefault: z.boolean().optional(),
});
export type PublishRequest = z.infer<typeof PublishRequestSchema>;

const EditImageEntrySchema = z.union([
  z.object({ imageId: UuidSchema }).strict(),
  z.object({ uploadId: UuidSchema }).strict(),
]);

export const EditRequestSchema = z
  .object({
    title: ListingTitleSchema.optional(),
    description: ListingDescriptionSchema.optional(),
    priceThb: PriceThbSchema.optional(),
    categoryId: z.number().int().positive().optional(),
    dormBuildingId: z.number().int().positive().nullable().optional(),
    tags: z.array(z.string()).max(LIMITS.tagsPerListing).optional(),
    contactLinks: RawContactLinksSchema.optional(),
    images: z
      .array(EditImageEntrySchema)
      .min(LIMITS.imagesPerListing.min)
      .max(LIMITS.imagesPerListing.max)
      .optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'At least one field must be provided' });
export type EditRequest = z.infer<typeof EditRequestSchema>;

export const EndItemRequestSchema = z.object({
  outcome: z.enum(END_OUTCOMES),
});
export type EndItemRequest = z.infer<typeof EndItemRequestSchema>;

export const SellerItemsQuerySchema = z.object({
  tab: z.enum(SELLER_TABS).default('live'),
});
export type SellerItemsQuery = z.infer<typeof SellerItemsQuerySchema>;

export const BrowseQuerySchema = z
  .object({
    q: z
      .string()
      .transform((v) => cleanSingleLine(v))
      .refine((v) => codePointLength(v) <= LIMITS.browseQueryMaxChars, {
        message: `Query must be at most ${LIMITS.browseQueryMaxChars} characters`,
      })
      .optional()
      .transform((v) => (v === '' ? undefined : v)),
    category: z.string().min(1).max(64).optional(),
    dorm: z.string().min(1).max(64).optional(),
    tags: z
      .union([z.string(), z.array(z.string())])
      .transform((v) =>
        (Array.isArray(v) ? v : [v]).flatMap((entry) => entry.split(',')).filter(Boolean),
      )
      .refine((v) => v.length <= LIMITS.tagsPerListing, {
        message: `At most ${LIMITS.tagsPerListing} tags`,
      })
      .optional(),
    minPrice: z.coerce.number().int().min(LIMITS.priceThb.min).max(LIMITS.priceThb.max).optional(),
    maxPrice: z.coerce.number().int().min(LIMITS.priceThb.min).max(LIMITS.priceThb.max).optional(),
    sort: z.enum(BROWSE_SORTS).optional(),
    page: z.coerce.number().int().min(1).max(LIMITS.browseMaxPage).default(1),
    limit: z.coerce.number().int().min(1).max(LIMITS.browseMaxLimit).default(LIMITS.browseDefaultLimit),
    purpose: z.enum(BROWSE_PURPOSES).default('SEARCH'),
  })
  .superRefine((v, ctx) => {
    if (v.minPrice !== undefined && v.maxPrice !== undefined && v.minPrice > v.maxPrice) {
      ctx.addIssue({ code: 'custom', path: ['minPrice'], message: 'minPrice must be <= maxPrice' });
    }
    if (v.purpose === 'SUGGESTION') {
      if (!v.q) {
        ctx.addIssue({ code: 'custom', path: ['q'], message: 'q is required for SUGGESTION' });
      }
      if (v.limit > LIMITS.suggestionMaxLimit) {
        ctx.addIssue({
          code: 'custom',
          path: ['limit'],
          message: `limit must be <= ${LIMITS.suggestionMaxLimit} for SUGGESTION`,
        });
      }
    }
  });
export type BrowseQuery = z.infer<typeof BrowseQuerySchema>;

export interface ItemCard {
  id: string;
  title: string;
  priceThb: number;
  categoryId: number;
  dormBuildingId: number | null;
  coverImageBaseUrl: string;
  sellerVerified: boolean;
  publishedAt: string;
}

export interface ItemImageDetail {
  id: string;
  baseUrl: string;
  width: number;
  height: number;
}

export interface ItemDetail extends ItemCard {
  description: string;
  tags: string[];
  expiresAt: string;
  images: ItemImageDetail[];
  sellerName: string | null;
  sellerAvatarUrl: string | null;
}

export interface SellerItem extends ItemDetail {
  status: ItemStatus;
  phase: Phase;
  contactLinks: ContactLinks | null;
  renewCount: number;
  graceEndsAt: string | null;
  endedAt: string | null;
  removalReason: RemovalReason | null;
}

/**
 * One entry of the seller's private sales history: only the title, price and sold date of a
 * listing they marked sold. Kept after the listing itself is deleted (90 days after it ended),
 * until the seller deletes the entry or the account.
 */
export interface SaleRecord {
  /** The sold listing's id. */
  id: string;
  title: string;
  priceThb: number;
  soldAt: string;
}

export interface MySalesResponse {
  /** Newest first. */
  sales: SaleRecord[];
}

export interface BrowseResponse {
  items: ItemCard[];
  page: number;
  limit: number;
  total: number;
  source: 'search' | 'database';
  categoryCounts?: Record<string, number>;
}

// ---------------------------------------------------------------------------
// Contact Reveal & Reports
// ---------------------------------------------------------------------------

export interface ContactReveal {
  links: ContactLinks;
  remainingToday: number;
}

export type ContactState =
  | { state: 'OWNER'; links: ContactLinks }
  | { state: 'REVEALED'; links: ContactLinks; remainingToday: number }
  | { state: 'READY'; remainingToday: number };

export const CreateReportRequestSchema = z.object({
  reason: z.enum(REPORT_REASONS),
  details: z
    .string()
    .transform((v) => cleanMultiline(v))
    .refine((v) => codePointLength(v) <= LIMITS.reportDetailsMaxChars, {
      message: `Details must be at most ${LIMITS.reportDetailsMaxChars} characters`,
    })
    .optional(),
});
export type CreateReportRequest = z.infer<typeof CreateReportRequestSchema>;

// ---------------------------------------------------------------------------
// Site Announcements
// ---------------------------------------------------------------------------

const AnnouncementMessageSchema = z
  .string()
  .refine((v) => !/[\r\n]/.test(v), { message: 'Announcement message must be a single line' })
  .transform((v) => cleanSingleLine(v))
  .refine(
    (v) => {
      const len = codePointLength(v);
      return len >= 1 && len <= LIMITS.announcementMaxChars;
    },
    { message: `Message must be 1-${LIMITS.announcementMaxChars} characters` },
  );

const AnnouncementLinkUrlSchema = z
  .string()
  .nullable()
  .transform((v, ctx) => {
    if (v === null) return null;
    const normalized = normalizeAnnouncementLinkUrl(v);
    if (normalized === null) {
      ctx.addIssue({ code: 'custom', message: 'Invalid announcement link URL' });
      return z.NEVER;
    }
    return normalized;
  });

export const AnnouncementRequestSchema = z
  .object({
    message: AnnouncementMessageSchema,
    linkUrl: AnnouncementLinkUrlSchema,
    tone: z.enum(ANNOUNCEMENT_TONES),
    dismissible: z.boolean(),
    startsAt: IsoDatetimeSchema,
    endsAt: IsoDatetimeSchema,
  })
  .superRefine((v, ctx) => {
    const start = Date.parse(v.startsAt);
    const end = Date.parse(v.endsAt);
    if (end <= start) {
      ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'endsAt must be after startsAt' });
    }
    if (end - start > LIMITS.announcementMaxDays * 86_400_000) {
      ctx.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: `Window cannot exceed ${LIMITS.announcementMaxDays} days`,
      });
    }
  });
export type AnnouncementRequest = z.infer<typeof AnnouncementRequestSchema>;

export const AnnouncementPatchRequestSchema = z
  .object({
    message: AnnouncementMessageSchema.optional(),
    linkUrl: AnnouncementLinkUrlSchema.optional(),
    tone: z.enum(ANNOUNCEMENT_TONES).optional(),
    dismissible: z.boolean().optional(),
    startsAt: IsoDatetimeSchema.optional(),
    endsAt: IsoDatetimeSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'At least one field must be provided' });
export type AnnouncementPatchRequest = z.infer<typeof AnnouncementPatchRequestSchema>;

export const AdminAnnouncementsQuerySchema = z.object({
  tab: z.enum(['current', 'ended']).default('current'),
});
export type AdminAnnouncementsQuery = z.infer<typeof AdminAnnouncementsQuerySchema>;

export interface Announcement {
  id: string;
  message: string;
  linkUrl: string | null;
  tone: AnnouncementTone;
  dismissible: boolean;
  endsAt: string;
}

export interface AdminAnnouncement extends Announcement {
  startsAt: string;
  phase: AnnouncementPhase;
  createdBy: string;
  createdAt: string;
  endedBy: string | null;
}

// ---------------------------------------------------------------------------
// Admin Console
// ---------------------------------------------------------------------------

export const AdminReportsQuerySchema = z.object({
  status: z.enum(['OPEN', 'DECIDED']).default('OPEN'),
});
export type AdminReportsQuery = z.infer<typeof AdminReportsQuerySchema>;

export const AdminItemsQuerySchema = z.object({
  q: z
    .string()
    .transform((v) => cleanSingleLine(v))
    .optional(),
  phase: z.enum(ITEM_PHASES).optional(),
  held: z.stringbool().optional(),
});
export type AdminItemsQuery = z.infer<typeof AdminItemsQuerySchema>;

export const AdminRemoveRequestSchema = z.object({
  reason: z.enum(REPORT_REASONS),
  legalHold: z.boolean().optional(),
});
export type AdminRemoveRequest = z.infer<typeof AdminRemoveRequestSchema>;

export const AdminLegalHoldRequestSchema = z.discriminatedUnion('hold', [
  z.object({ hold: z.literal(true), reason: z.enum(LEGAL_HOLD_REASONS) }),
  z.object({ hold: z.literal(false), reason: z.enum(LEGAL_HOLD_RELEASE_REASONS) }),
]);
export type AdminLegalHoldRequest = z.infer<typeof AdminLegalHoldRequestSchema>;

export const AdminUsersQuerySchema = z.object({
  q: z
    .string()
    .transform((v) => cleanSingleLine(v))
    .optional(),
  status: z.enum(USER_STATUSES).optional(),
});
export type AdminUsersQuery = z.infer<typeof AdminUsersQuerySchema>;

export const AdminBanRequestSchema = z.object({
  reason: z.enum(REPORT_REASONS),
  legalHold: z.boolean().optional(),
});
export type AdminBanRequest = z.infer<typeof AdminBanRequestSchema>;

export const AdminResetProfileRequestSchema = z.object({
  reason: z.enum(PROFILE_RESET_REASONS),
});
export type AdminResetProfileRequest = z.infer<typeof AdminResetProfileRequestSchema>;

export interface AdminUser {
  id: string;
  name: string | null;
  googleShortName: string | null;
  role: UserRole;
  status: UserStatus;
  isChulaVerified: boolean;
  createdAt: string;
  lastActiveAt: string | null;
  liveListings: number;
  listingsRemovedByAdmin: number;
  upheldReports: number;
  avatarUrl: string | null;
  bannedReason: ReportReason | null;
}

export const AdminTakedownsQuerySchema = z.object({
  status: z.enum(['PENDING', 'DECIDED']).default('PENDING'),
});
export type AdminTakedownsQuery = z.infer<typeof AdminTakedownsQuerySchema>;

export const TakedownCreateRequestSchema = z.object({
  itemId: UuidSchema,
  receivedAt: IsoDatetimeSchema,
  channel: z.enum(TAKEDOWN_CHANNELS),
  requester: z.enum(TAKEDOWN_REQUESTERS),
  grounds: z.enum(TAKEDOWN_GROUNDS),
  reference: z
    .string()
    .transform((v) => cleanSingleLine(v))
    .refine(
      (v) => {
        const len = codePointLength(v);
        return len >= 1 && len <= LIMITS.takedownReferenceMaxChars;
      },
      { message: `Reference must be 1-${LIMITS.takedownReferenceMaxChars} characters` },
    )
    .refine((v) => !hasDisallowedTakedownPii(v), {
      message: 'Reference must not contain email addresses or phone numbers',
    }),
});
export type TakedownCreateRequest = z.infer<typeof TakedownCreateRequestSchema>;

export const TakedownDecisionRequestSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('REMOVE') }),
  z.object({ decision: z.literal('REJECT'), rejectReason: z.enum(TAKEDOWN_REJECT_REASONS) }),
]);
export type TakedownDecisionRequest = z.infer<typeof TakedownDecisionRequestSchema>;

export const AdminAccessLogsQuerySchema = z
  .object({
    actorId: UuidSchema.optional(),
    targetId: UuidSchema.optional(),
    eventType: z.string().min(1).max(64).optional(),
    from: IsoDatetimeSchema,
    to: IsoDatetimeSchema,
    purpose: z.enum(ACCESS_LOG_PURPOSES),
    limit: z.coerce.number().int().min(1).max(200).default(100),
  })
  .superRefine((v, ctx) => {
    const fromMs = Date.parse(v.from);
    const toMs = Date.parse(v.to);
    if (toMs < fromMs) {
      ctx.addIssue({ code: 'custom', path: ['to'], message: 'to must be >= from' });
    }
    if (toMs - fromMs > LIMITS.accessLogMaxRangeDays * 86_400_000) {
      ctx.addIssue({
        code: 'custom',
        path: ['to'],
        message: `Date range cannot exceed ${LIMITS.accessLogMaxRangeDays} days`,
      });
    }
  });
export type AdminAccessLogsQuery = z.infer<typeof AdminAccessLogsQuerySchema>;

export interface AdminReportEntry {
  id: string;
  reason: ReportReason;
  details: string | null;
  countsTowardAutoHide: boolean;
  status: ReportStatus;
  reporterVerified: boolean;
  reporterAccountAgeDays: number;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface AdminOpenReportGroup {
  itemId: string;
  title: string;
  priceThb: number;
  status: ItemStatus;
  phase: Phase;
  sellerId: string;
  sellerName: string | null;
  legalHold: boolean;
  coverImageBaseUrl: string;
  openReportCount: number;
  eligibleReportCount: number;
  suggestedReason: ReportReason;
  reports: AdminReportEntry[];
}

export interface AdminDecidedReportItem {
  id: string;
  itemId: string;
  itemTitle: string;
  reason: ReportReason;
  details: string | null;
  status: 'UPHELD' | 'DISMISSED';
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface AdminItemSummary {
  id: string;
  title: string;
  priceThb: number;
  categoryId: number;
  dormBuildingId: number | null;
  status: ItemStatus;
  phase: Phase;
  sellerId: string;
  sellerName: string | null;
  legalHold: boolean;
  legalHoldReason: LegalHoldReason | null;
  legalHoldSince: string | null;
  removalReason: RemovalReason | null;
  openReportCount: number;
  publishedAt: string;
  expiresAt: string;
  endedAt: string | null;
  createdAt: string;
  coverImageBaseUrl: string;
}

export interface AdminItemDetail extends AdminItemSummary {
  description: string;
  tags: string[];
  renewCount: number;
  contactLinks: ContactLinks | null;
  images: Array<ItemImageDetail & { purgeStatus: PurgeStatus }>;
  reports: AdminReportEntry[];
}

export interface AdminUserDetail {
  user: AdminUser;
  listings: AdminItemSummary[];
}

export interface TakedownRequestItem {
  id: string;
  code: string;
  receivedAt: string;
  channel: TakedownChannel;
  requester: TakedownRequester;
  grounds: TakedownGrounds;
  reference: string;
  itemId: string;
  itemTitle: string;
  status: TakedownStatus;
  rejectReason: TakedownRejectReason | null;
  recordedBy: string;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface AdminAccessLogEntry {
  id: string;
  eventType: string;
  actorType: string;
  actorId: string | null;
  targetId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}
