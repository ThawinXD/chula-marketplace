import type { AnnouncementPhase, ItemStatus, Phase } from './enums.ts';
import { LIMITS } from './limits.ts';

const GRACE_WINDOW_MS = LIMITS.graceHours * 3_600_000;

/**
 * Derives a listing's lifecycle phase from its status and expiresAt timestamp.
 * Mirrors the PostgreSQL `item_phases` view exactly.
 */
export function phaseOf(item: { status: ItemStatus; expiresAt: Date }, now: Date = new Date()): Phase {
  if (item.status === 'UNDER_REVIEW') return 'UNDER_REVIEW';
  if (item.status !== 'ACTIVE') return 'ENDED';
  if (item.expiresAt > now) return 'LIVE';
  if (item.expiresAt.getTime() > now.getTime() - GRACE_WINDOW_MS) return 'GRACE';
  return 'DUE_FOR_PURGE';
}

/**
 * Derives a site announcement's phase from its schedule and cancellation timestamp.
 */
export function announcementPhaseOf(
  announcement: { startsAt: Date; endsAt: Date; cancelledAt: Date | null },
  now: Date = new Date(),
): AnnouncementPhase {
  if (announcement.cancelledAt !== null) return 'CANCELLED';
  if (now < announcement.startsAt) return 'SCHEDULED';
  if (now < announcement.endsAt) return 'LIVE';
  return 'ENDED';
}
