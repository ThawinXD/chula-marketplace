// Enumerations backed by PostgreSQL TEXT + CHECK constraints.
// A database test compares each array against pg_constraint so SQL and TypeScript stay in step.

export const USER_ROLES = ['USER', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ['ACTIVE', 'BANNED', 'DELETED'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const REPORT_REASONS = ['SCAM', 'PROHIBITED_ITEM', 'FAKE_CONTACT', 'SPAM', 'OTHER'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const ITEM_STATUSES = [
  'ACTIVE',
  'SOLD',
  'REMOVED',
  'UNDER_REVIEW',
  'REMOVED_BY_ADMIN',
  'PURGED',
] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

export const LEGAL_HOLD_REASONS = [
  'SCAM_EVIDENCE',
  'POLICE_REPORT',
  'OFFICIAL_REQUEST',
  'TAKEDOWN_REVIEW',
  'BAN_REVIEW',
] as const;
export type LegalHoldReason = (typeof LEGAL_HOLD_REASONS)[number];

export const REMOVAL_REASONS = [
  'SCAM',
  'PROHIBITED_ITEM',
  'FAKE_CONTACT',
  'SPAM',
  'OTHER',
  'LEGAL_TAKEDOWN',
  'SELLER_BANNED',
] as const;
export type RemovalReason = (typeof REMOVAL_REASONS)[number];

export const PURGE_STATUSES = ['NONE', 'PENDING', 'PURGED'] as const;
export type PurgeStatus = (typeof PURGE_STATUSES)[number];

export const REPORT_STATUSES = ['OPEN', 'UPHELD', 'DISMISSED'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const CONSENT_RECORD_TYPES = ['ACKNOWLEDGEMENT', 'CONSENT'] as const;
export type ConsentRecordType = (typeof CONSENT_RECORD_TYPES)[number];

export const CONSENT_TYPES = [
  'TOS_ACK',
  'PRIVACY_NOTICE_ACK',
  'CONTACT_VISIBILITY_ACK',
  'ANALYTICS_COOKIES',
] as const;
export type ConsentType = (typeof CONSENT_TYPES)[number];

export const OUTBOX_TOPICS = [
  'SEARCH_SYNC',
  'EMAIL_EXPIRY_REMINDER',
  'EMAIL_LISTING_HIDDEN',
  'EMAIL_LISTING_REMOVED',
  'EMAIL_WELCOME',
  'EMAIL_ADDRESS_CODE',
  'ADMIN_ALERT',
] as const;
export type OutboxTopic = (typeof OUTBOX_TOPICS)[number];

export const TAKEDOWN_CHANNELS = ['EMAIL', 'LETTER', 'OFFICIAL_ORDER'] as const;
export type TakedownChannel = (typeof TAKEDOWN_CHANNELS)[number];

export const TAKEDOWN_REQUESTERS = ['RIGHTS_HOLDER', 'AUTHORITY', 'INDIVIDUAL', 'OTHER'] as const;
export type TakedownRequester = (typeof TAKEDOWN_REQUESTERS)[number];

export const TAKEDOWN_GROUNDS = [
  'IP_INFRINGEMENT',
  'ILLEGAL_ITEM',
  'PERSONAL_DATA',
  'DEFAMATION',
  'OTHER',
] as const;
export type TakedownGrounds = (typeof TAKEDOWN_GROUNDS)[number];

export const TAKEDOWN_STATUSES = ['PENDING', 'REMOVED', 'REJECTED'] as const;
export type TakedownStatus = (typeof TAKEDOWN_STATUSES)[number];

export const TAKEDOWN_REJECT_REASONS = [
  'NOT_UNLAWFUL',
  'INSUFFICIENT_DETAIL',
  'ALREADY_ENDED',
  'OTHER',
] as const;
export type TakedownRejectReason = (typeof TAKEDOWN_REJECT_REASONS)[number];

export const ANNOUNCEMENT_TONES = ['INFO', 'WARNING'] as const;
export type AnnouncementTone = (typeof ANNOUNCEMENT_TONES)[number];

export const ACTOR_TYPES = ['USER', 'ADMIN', 'SYSTEM'] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

export const NOTIFICATION_KINDS = [
  'LISTING_EXPIRED',
  'LISTING_HIDDEN',
  'LISTING_RESTORED',
  'LISTING_REMOVED',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

// Derived and API-only enumerations (not stored as SQL CHECK constraints).

export const ITEM_PHASES = ['LIVE', 'GRACE', 'DUE_FOR_PURGE', 'UNDER_REVIEW', 'ENDED'] as const;
export type Phase = (typeof ITEM_PHASES)[number];

export const ANNOUNCEMENT_PHASES = ['SCHEDULED', 'LIVE', 'ENDED', 'CANCELLED'] as const;
export type AnnouncementPhase = (typeof ANNOUNCEMENT_PHASES)[number];

export const LEGAL_HOLD_RELEASE_REASONS = [
  'CASE_CLOSED',
  'NO_LONGER_NEEDED',
  'SET_IN_ERROR',
] as const;
export type LegalHoldReleaseReason = (typeof LEGAL_HOLD_RELEASE_REASONS)[number];

export const PROFILE_RESET_REASONS = [
  'CONTACT_DETAILS',
  'OFFENSIVE',
  'IMPERSONATION',
  'OTHER',
] as const;
export type ProfileResetReason = (typeof PROFILE_RESET_REASONS)[number];

export const ACCESS_LOG_PURPOSES = [
  'REPORT_REVIEW',
  'OFFICIAL_REQUEST',
  'SECURITY_INCIDENT',
  'USER_REQUEST',
] as const;
export type AccessLogPurpose = (typeof ACCESS_LOG_PURPOSES)[number];

export const BROWSE_SORTS = ['relevance', 'newest', 'price_asc', 'price_desc'] as const;
export type BrowseSort = (typeof BROWSE_SORTS)[number];

export const BROWSE_PURPOSES = ['SEARCH', 'SUGGESTION'] as const;
export type BrowsePurpose = (typeof BROWSE_PURPOSES)[number];

export const UPLOAD_CONTENT_TYPES = ['image/webp', 'image/jpeg', 'image/png'] as const;
export type UploadContentType = (typeof UPLOAD_CONTENT_TYPES)[number];

export const END_OUTCOMES = ['SOLD', 'REMOVED'] as const;
export type EndOutcome = (typeof END_OUTCOMES)[number];

export const SELLER_TABS = ['live', 'expired', 'ended'] as const;
export type SellerTab = (typeof SELLER_TABS)[number];

export const HEALTH_STATUSES = ['ok', 'degraded', 'down'] as const;
export type HealthStatus = (typeof HEALTH_STATUSES)[number];
