import type { Db } from '@chula-marketplace/db';
import {
  LIMITS,
  type AdminAnnouncement,
  type Announcement,
  type AnnouncementPatchRequest,
  type AnnouncementPhase,
  type AnnouncementRequest,
} from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.ts';
import type { RequestContext } from '../common/request-context.ts';
import { DB } from '../common/tokens.ts';
import { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import {
  AnnouncementsRepository,
  type AdminAnnouncementRow,
} from '../data/repositories/announcements.repository.ts';

const MAX_PAST_START_MS = 5 * 60_000;
const DAY_MS = 86_400_000;

function isPgExclusionViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === '23P01'
  );
}

function announcementPhaseOf(
  row: Pick<AdminAnnouncementRow, 'startsAt' | 'endsAt' | 'cancelledAt'>,
  now: Date = new Date(),
): AnnouncementPhase {
  if (row.cancelledAt !== null) return 'CANCELLED';
  if (row.startsAt > now) return 'SCHEDULED';
  if (row.endsAt > now) return 'LIVE';
  return 'ENDED';
}

function toAdminAnnouncement(row: AdminAnnouncementRow, now: Date = new Date()): AdminAnnouncement {
  return {
    id: row.id,
    message: row.message,
    linkUrl: row.linkUrl,
    tone: row.tone,
    dismissible: row.dismissible,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    phase: announcementPhaseOf(row, now),
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    endedBy: row.endedBy,
  };
}

@Injectable()
export class AnnouncementsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly announcementsRepo: AnnouncementsRepository,
    private readonly accessLogsRepo: AccessLogsRepository,
  ) {}

  async getCurrent(): Promise<Announcement | null> {
    const row = await this.announcementsRepo.findCurrent(this.db);
    if (!row) return null;
    return {
      id: row.id,
      message: row.message,
      linkUrl: row.linkUrl,
      tone: row.tone,
      dismissible: row.dismissible,
      endsAt: row.endsAt.toISOString(),
    };
  }

  async listAdmin(tab: 'current' | 'ended'): Promise<{ announcements: AdminAnnouncement[] }> {
    const rows = await this.announcementsRepo.listAdminByTab(this.db, tab);
    const now = new Date();
    return { announcements: rows.map((row) => toAdminAnnouncement(row, now)) };
  }

  async create(ctx: RequestContext, req: AnnouncementRequest): Promise<AdminAnnouncement> {
    const adminId = ctx.actor!.userId;
    const startsAt = new Date(req.startsAt);
    const endsAt = new Date(req.endsAt);

    if (startsAt.getTime() < Date.now() - MAX_PAST_START_MS) {
      throw new AppError('VALIDATION_FAILED', { fields: { startsAt: 'TOO_FAR_IN_PAST' } });
    }

    try {
      const created = await this.db.transaction().execute(async (tx) => {
        const conflictingId = await this.announcementsRepo.findOverlappingId(tx, startsAt, endsAt);
        if (conflictingId) {
          throw new AppError('ANNOUNCEMENT_OVERLAP', { conflictingId });
        }

        const row = await this.announcementsRepo.insert(tx, {
          message: req.message,
          linkUrl: req.linkUrl,
          tone: req.tone,
          dismissible: req.dismissible,
          startsAt,
          endsAt,
          createdBy: adminId,
        });

        // Never store announcement message text in audit logs; keep only ID, tone, and window.
        await this.accessLogsRepo.insert(tx, ctx, 'ANNOUNCEMENT_CREATED', {
          targetId: row.id,
          metadata: {
            tone: row.tone,
            startsAt: row.startsAt.toISOString(),
            endsAt: row.endsAt.toISOString(),
          },
        });
        return row;
      });

      return toAdminAnnouncement(created);
    } catch (error) {
      if (isPgExclusionViolation(error)) {
        throw new AppError('ANNOUNCEMENT_OVERLAP');
      }
      throw error;
    }
  }

  async update(
    ctx: RequestContext,
    id: string,
    req: AnnouncementPatchRequest,
  ): Promise<AdminAnnouncement> {
    try {
      const updated = await this.db.transaction().execute(async (tx) => {
        const existing = await this.announcementsRepo.findForUpdate(tx, id);
        if (!existing) {
          throw new AppError('NOT_FOUND');
        }
        if (announcementPhaseOf(existing) !== 'SCHEDULED') {
          throw new AppError('INVALID_STATE');
        }

        const startsAt = req.startsAt !== undefined ? new Date(req.startsAt) : existing.startsAt;
        const endsAt = req.endsAt !== undefined ? new Date(req.endsAt) : existing.endsAt;

        if (req.startsAt !== undefined && startsAt.getTime() < Date.now() - MAX_PAST_START_MS) {
          throw new AppError('VALIDATION_FAILED', { fields: { startsAt: 'TOO_FAR_IN_PAST' } });
        }
        if (endsAt.getTime() <= startsAt.getTime()) {
          throw new AppError('VALIDATION_FAILED', { fields: { endsAt: 'ENDS_BEFORE_STARTS' } });
        }
        if (endsAt.getTime() - startsAt.getTime() > LIMITS.announcementMaxDays * DAY_MS) {
          throw new AppError('VALIDATION_FAILED', { fields: { endsAt: 'WINDOW_TOO_LONG' } });
        }

        const conflictingId = await this.announcementsRepo.findOverlappingId(
          tx,
          startsAt,
          endsAt,
          id,
        );
        if (conflictingId) {
          throw new AppError('ANNOUNCEMENT_OVERLAP', { conflictingId });
        }

        const row = await this.announcementsRepo.update(tx, id, {
          message: req.message ?? existing.message,
          linkUrl: req.linkUrl !== undefined ? req.linkUrl : existing.linkUrl,
          tone: req.tone ?? existing.tone,
          dismissible: req.dismissible ?? existing.dismissible,
          startsAt,
          endsAt,
        });

        await this.accessLogsRepo.insert(tx, ctx, 'ANNOUNCEMENT_UPDATED', {
          targetId: row.id,
          metadata: {
            tone: row.tone,
            startsAt: row.startsAt.toISOString(),
            endsAt: row.endsAt.toISOString(),
          },
        });
        return row;
      });

      return toAdminAnnouncement(updated);
    } catch (error) {
      if (isPgExclusionViolation(error)) {
        throw new AppError('ANNOUNCEMENT_OVERLAP');
      }
      throw error;
    }
  }

  async end(ctx: RequestContext, id: string): Promise<AdminAnnouncement> {
    const adminId = ctx.actor!.userId;
    const ended = await this.db.transaction().execute(async (tx) => {
      const existing = await this.announcementsRepo.findForUpdate(tx, id);
      if (!existing) {
        throw new AppError('NOT_FOUND');
      }

      const phase = announcementPhaseOf(existing);
      if (phase !== 'LIVE' && phase !== 'SCHEDULED') {
        throw new AppError('INVALID_STATE');
      }

      const how = phase === 'LIVE' ? 'STOPPED' : 'CANCELLED';
      const row =
        phase === 'LIVE'
          ? await this.announcementsRepo.stopLive(tx, id, adminId)
          : await this.announcementsRepo.cancelScheduled(tx, id, adminId);

      await this.accessLogsRepo.insert(tx, ctx, 'ANNOUNCEMENT_ENDED', {
        targetId: row.id,
        metadata: {
          how,
          tone: row.tone,
          startsAt: row.startsAt.toISOString(),
          endsAt: row.endsAt.toISOString(),
        },
      });
      return row;
    });

    return toAdminAnnouncement(ended);
  }
}
