import type { Db } from '@chula-marketplace/db';
import type {
  AdminAccessLogEntry,
  AdminAccessLogsQuery,
  AdminBanRequest,
  AdminDecidedReportItem,
  AdminItemDetail,
  AdminItemSummary,
  AdminItemsQuery,
  AdminLegalHoldRequest,
  AdminOpenReportGroup,
  AdminReportEntry,
  AdminUsersQuery,
  AdminUser,
  AdminUserDetail,
  ProfileResetReason,
  ReportReason,
} from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.ts';
import type { Config } from '../common/config.ts';
import type { RequestContext } from '../common/request-context.ts';
import { CONFIG, DB } from '../common/tokens.ts';
import { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import { AvatarsRepository } from '../data/repositories/avatars.repository.ts';
import { ImagesRepository } from '../data/repositories/images.repository.ts';
import {
  ItemsRepository,
  type AdminItemSummaryRow,
} from '../data/repositories/items.repository.ts';
import { NotificationsRepository } from '../data/repositories/notifications.repository.ts';
import { OutboxRepository } from '../data/repositories/outbox.repository.ts';
import {
  ReportsRepository,
  type AdminReportRow,
} from '../data/repositories/reports.repository.ts';
import { SessionsRepository } from '../data/repositories/sessions.repository.ts';
import { TagsRepository } from '../data/repositories/tags.repository.ts';
import { UsersRepository, type AdminUserRow } from '../data/repositories/users.repository.ts';
import { PurgeService } from './purge.service.ts';

function mostCommonReason(reports: readonly AdminReportRow[]): ReportReason {
  const counts = new Map<ReportReason, number>();
  for (const r of reports) {
    counts.set(r.reason, (counts.get(r.reason) ?? 0) + 1);
  }
  let best: ReportReason = reports[0]?.reason ?? 'OTHER';
  let bestCount = -1;
  for (const [reason, count] of counts.entries()) {
    if (count > bestCount) {
      best = reason;
      bestCount = count;
    }
  }
  return best;
}

function toReportEntry(row: AdminReportRow): AdminReportEntry {
  return {
    id: row.id,
    reason: row.reason,
    details: row.details,
    countsTowardAutoHide: row.countsTowardAutoHide,
    status: row.status,
    reporterVerified: row.reporterVerified,
    reporterAccountAgeDays: row.reporterAccountAgeDays,
    resolvedBy: row.resolvedBy,
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class ModerationService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
    private readonly itemsRepo: ItemsRepository,
    private readonly imagesRepo: ImagesRepository,
    private readonly tagsRepo: TagsRepository,
    private readonly reportsRepo: ReportsRepository,
    private readonly usersRepo: UsersRepository,
    private readonly avatarsRepo: AvatarsRepository,
    private readonly sessionsRepo: SessionsRepository,
    private readonly outboxRepo: OutboxRepository,
    private readonly accessLogsRepo: AccessLogsRepository,
    private readonly purgeService: PurgeService,
    private readonly notificationsRepo: NotificationsRepository,
  ) {}

  async listReports(
    status: 'OPEN' | 'DECIDED',
  ): Promise<{ open?: AdminOpenReportGroup[]; decided?: AdminDecidedReportItem[] }> {
    const imgBase = this.config.IMG_PUBLIC_BASE.replace(/\/$/, '');

    if (status === 'OPEN') {
      const items = await this.reportsRepo.listOpenReportItems(this.db);
      const reportRows = await this.reportsRepo.listForAdminItems(
        this.db,
        items.map((i) => i.itemId),
        true,
      );
      const byItem = new Map<string, AdminReportRow[]>();
      for (const r of reportRows) {
        const list = byItem.get(r.itemId);
        if (list) list.push(r);
        else byItem.set(r.itemId, [r]);
      }

      return {
        open: items.map((item) => {
          const itemReports = byItem.get(item.itemId) ?? [];
          return {
            itemId: item.itemId,
            title: item.title,
            priceThb: item.priceThb,
            status: item.status,
            phase: item.phase,
            sellerId: item.sellerId,
            sellerName: item.sellerName,
            legalHold: item.legalHold,
            coverImageBaseUrl: item.coverImageId
              ? `${imgBase}/items/${item.itemId}/${item.coverImageId}`
              : '',
            openReportCount: item.openReportCount,
            eligibleReportCount: item.eligibleReportCount,
            suggestedReason: mostCommonReason(itemReports),
            reports: itemReports.map(toReportEntry),
          };
        }),
      };
    }

    const decidedRows = await this.reportsRepo.listDecidedLast90Days(this.db);
    return {
      decided: decidedRows.map((row) => ({
        id: row.id,
        itemId: row.itemId,
        itemTitle: row.itemTitle,
        reason: row.reason,
        details: row.details,
        status: row.status,
        resolvedBy: row.resolvedBy,
        resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  async listItems(query: AdminItemsQuery): Promise<{ items: AdminItemSummary[] }> {
    const rows = await this.itemsRepo.listForAdmin(this.db, {
      q: query.q,
      phase: query.phase,
      held: query.held,
    });
    return { items: rows.map((row) => this.toItemSummary(row)) };
  }

  async getItem(itemId: string): Promise<AdminItemDetail> {
    const row = await this.itemsRepo.findAdminDetailById(this.db, itemId);
    if (!row) {
      throw new AppError('NOT_FOUND');
    }

    const [images, tags, reports] = await Promise.all([
      this.imagesRepo.listAllByItemId(this.db, itemId),
      this.tagsRepo.listNamesByItemId(this.db, itemId),
      this.reportsRepo.listForAdminItems(this.db, [itemId], false),
    ]);

    const imgBase = this.config.IMG_PUBLIC_BASE.replace(/\/$/, '');
    return {
      ...this.toItemSummary(row),
      description: row.description,
      tags,
      renewCount: row.renewCount,
      contactLinks: row.contactLinks,
      images: images.map((img) => ({
        id: img.id,
        baseUrl: `${imgBase}/items/${row.id}/${img.id}`,
        width: img.width,
        height: img.height,
        purgeStatus: img.purgeStatus,
      })),
      reports: reports.map(toReportEntry),
    };
  }

  async restoreItem(ctx: RequestContext, itemId: string): Promise<{ ok: true }> {
    const adminId = ctx.actor!.userId;
    await this.db.transaction().execute(async (tx) => {
      const item = await this.itemsRepo.findForUpdate(tx, itemId);
      if (!item) {
        throw new AppError('NOT_FOUND');
      }
      if (item.status !== 'UNDER_REVIEW') {
        throw new AppError('INVALID_STATE');
      }

      await this.itemsRepo.restoreFromUnderReview(tx, itemId);
      await this.reportsRepo.resolveOpenForItem(tx, itemId, 'DISMISSED', adminId);
      await this.accessLogsRepo.insert(tx, ctx, 'LISTING_RESTORED', { targetId: itemId });
      await this.outboxRepo.enqueue(tx, 'SEARCH_SYNC', { itemId });
      await this.notificationsRepo.insertForItems(tx, 'LISTING_RESTORED', [itemId]);
    });

    return { ok: true };
  }

  async removeItem(
    ctx: RequestContext,
    itemId: string,
    reason: ReportReason,
    options: { legalHold?: boolean } = {},
  ): Promise<{ ok: true }> {
    const adminId = ctx.actor!.userId;
    let shouldPurge = false;

    const runTx = () =>
      this.db.transaction().execute(async (tx) => {
        const item = await this.itemsRepo.findForUpdate(tx, itemId);
        if (!item) {
          throw new AppError('NOT_FOUND');
        }
        if (item.status !== 'ACTIVE' && item.status !== 'UNDER_REVIEW') {
          throw new AppError('INVALID_STATE');
        }

        let effectiveLegalHold = item.legalHold;
        if (options.legalHold && !item.legalHold) {
          const holdReason = reason === 'SCAM' ? 'SCAM_EVIDENCE' : 'OFFICIAL_REQUEST';
          await this.itemsRepo.setLegalHold(tx, itemId, holdReason);
          await this.accessLogsRepo.insert(tx, ctx, 'LEGAL_HOLD_SET', {
            targetId: itemId,
            metadata: { reason: holdReason },
          });
          effectiveLegalHold = true;
        }

        await this.itemsRepo.removeByAdmin(tx, itemId, reason);
        await this.reportsRepo.resolveOpenForItem(tx, itemId, 'UPHELD', adminId);
        if (!effectiveLegalHold) {
          await this.imagesRepo.markPendingByItemId(tx, itemId);
          shouldPurge = true;
        }

        await this.accessLogsRepo.insert(tx, ctx, 'LISTING_REMOVED_BY_ADMIN', {
          targetId: itemId,
          metadata: { reason },
        });
        await this.outboxRepo.enqueue(tx, 'SEARCH_SYNC', { itemId });
        await this.outboxRepo.enqueue(tx, 'EMAIL_LISTING_REMOVED', { itemId });
        await this.notificationsRepo.insertForItems(tx, 'LISTING_REMOVED', [itemId]);
      });

    if (options.legalHold) {
      await this.purgeService.withItemLock(itemId, runTx);
    } else {
      await runTx();
    }

    if (shouldPurge) {
      await this.purgeService.purgeItemNow(itemId);
    }
    return { ok: true };
  }

  async setLegalHold(
    ctx: RequestContext,
    itemId: string,
    req: AdminLegalHoldRequest,
  ): Promise<{ ok: true }> {
    let shouldPurge = false;

    const runTx = () =>
      this.db.transaction().execute(async (tx) => {
        const item = await this.itemsRepo.findForUpdate(tx, itemId);
        if (!item) {
          throw new AppError('NOT_FOUND');
        }

        if (req.hold) {
          if (item.legalHold) {
            throw new AppError('INVALID_STATE');
          }
          await this.itemsRepo.setLegalHold(tx, itemId, req.reason);
          await this.accessLogsRepo.insert(tx, ctx, 'LEGAL_HOLD_SET', {
            targetId: itemId,
            metadata: { reason: req.reason },
          });
        } else {
          if (!item.legalHold) {
            throw new AppError('INVALID_STATE');
          }
          await this.itemsRepo.releaseLegalHold(tx, itemId);
          const isEnded = item.status !== 'ACTIVE' && item.status !== 'UNDER_REVIEW';
          if (isEnded) {
            await this.imagesRepo.markPendingByItemId(tx, itemId);
          }
          // Purge immediately for ended items and for any images dropped during live edits while held.
          shouldPurge = true;
          await this.accessLogsRepo.insert(tx, ctx, 'LEGAL_HOLD_RELEASED', {
            targetId: itemId,
            metadata: { reason: req.reason },
          });
        }
      });

    if (req.hold) {
      await this.purgeService.withItemLock(itemId, runTx);
    } else {
      await runTx();
    }

    if (shouldPurge) {
      await this.purgeService.purgeItemNow(itemId);
    }
    return { ok: true };
  }

  async listUsers(query: AdminUsersQuery): Promise<{ users: AdminUser[] }> {
    const rows = await this.usersRepo.listForAdmin(this.db, {
      q: query.q,
      status: query.status,
    });
    return { users: rows.map((row) => this.toAdminUser(row)) };
  }

  async getUser(userId: string): Promise<AdminUserDetail> {
    const user = await this.usersRepo.findAdminById(this.db, userId);
    if (!user) {
      throw new AppError('NOT_FOUND');
    }
    const listings = await this.itemsRepo.listForAdmin(this.db, { sellerId: userId });
    return {
      user: this.toAdminUser(user),
      listings: listings.map((row) => this.toItemSummary(row)),
    };
  }

  async banUser(
    ctx: RequestContext,
    userId: string,
    req: AdminBanRequest,
  ): Promise<{ ok: true; removedItemIds: string[] }> {
    const adminId = ctx.actor!.userId;
    if (userId === adminId) {
      throw new AppError('INVALID_STATE');
    }

    const runBanTx = () =>
      this.db.transaction().execute(async (tx) => {
        // Lock order: user row first before any item updates.
        const user = await this.usersRepo.findForUpdateWithStatus(tx, userId);
        if (!user) {
          throw new AppError('NOT_FOUND');
        }
        if (user.role === 'ADMIN') {
          throw new AppError('FORBIDDEN');
        }
        if (user.status !== 'ACTIVE') {
          throw new AppError('INVALID_STATE');
        }

        await this.usersRepo.banUser(tx, userId, req.reason);
        await this.sessionsRepo.revokeAllForUser(tx, userId);

        if (req.legalHold) {
          const heldIds = await this.itemsRepo.holdAllForBannedSeller(tx, userId);
          for (const heldId of heldIds) {
            await this.accessLogsRepo.insert(tx, ctx, 'LEGAL_HOLD_SET', {
              targetId: heldId,
              metadata: { reason: 'BAN_REVIEW' },
            });
          }
        }

        const removed = await this.itemsRepo.removeActiveForBannedSeller(tx, userId);
        const removedIds = removed.map((r) => r.id);
        await this.reportsRepo.resolveOpenForItems(tx, removedIds, 'UPHELD', adminId);
        const toPurge: string[] = [];
        // No EMAIL_LISTING_REMOVED here: the account is banned, so it gets no seller emails.
        for (const item of removed) {
          await this.outboxRepo.enqueue(tx, 'SEARCH_SYNC', { itemId: item.id });
          if (!item.legalHold) {
            await this.imagesRepo.markPendingByItemId(tx, item.id);
            toPurge.push(item.id);
          }
        }

        await this.accessLogsRepo.insert(tx, ctx, 'USER_BANNED', {
          targetId: userId,
          metadata: { reason: req.reason, legalHold: Boolean(req.legalHold) },
        });

        return {
          removedItemIds: removedIds,
          purgeItemIds: toPurge,
        };
      });

    const { removedItemIds, purgeItemIds } = req.legalHold
      ? await this.purgeService.withItemLocks(
          await this.itemsRepo.listIdsBySeller(this.db, userId),
          runBanTx,
        )
      : await runBanTx();

    for (const itemId of purgeItemIds) {
      await this.purgeService.purgeItemNow(itemId);
    }

    return { ok: true, removedItemIds };
  }

  async resetUserProfile(
    ctx: RequestContext,
    userId: string,
    reason: ProfileResetReason,
  ): Promise<{ ok: true; liveItemIds: string[] }> {
    const replacedAvatarIds = await this.db.transaction().execute(async (tx) => {
      // Lock user row first to serialize against concurrent avatar updates.
      const user = await this.usersRepo.findForUpdateWithStatus(tx, userId);
      if (!user) {
        throw new AppError('NOT_FOUND');
      }
      if (user.status === 'DELETED') {
        throw new AppError('INVALID_STATE');
      }

      await this.usersRepo.clearCustomName(tx, userId);
      const oldAvatarIds = await this.avatarsRepo.markCurrentPending(tx, userId);
      await this.accessLogsRepo.insert(tx, ctx, 'PROFILE_RESET_BY_ADMIN', {
        targetId: userId,
        metadata: { reason },
      });
      return oldAvatarIds;
    });

    for (const avatarId of replacedAvatarIds) {
      await this.purgeService.purgeAvatarNow(avatarId);
    }

    const liveItemIds = await this.itemsRepo.listLiveIdsBySeller(this.db, userId);
    return { ok: true, liveItemIds };
  }

  async queryAccessLogs(
    ctx: RequestContext,
    query: AdminAccessLogsQuery,
  ): Promise<{ logs: AdminAccessLogEntry[] }> {
    const rows = await this.accessLogsRepo.queryForAdmin(this.db, {
      actorId: query.actorId,
      targetId: query.targetId,
      eventType: query.eventType,
      from: new Date(query.from),
      to: new Date(query.to),
      limit: query.limit,
    });

    await this.accessLogsRepo.insert(this.db, ctx, 'ADMIN_LOG_ACCESSED', {
      metadata: {
        purpose: query.purpose,
        filters: {
          actorId: query.actorId ?? null,
          targetId: query.targetId ?? null,
          eventType: query.eventType ?? null,
          from: query.from,
          to: query.to,
          limit: query.limit,
        },
        rowCount: rows.length,
      },
    });

    return {
      logs: rows.map((row) => ({
        id: row.id,
        eventType: row.eventType,
        actorType: row.actorType,
        actorId: row.actorId,
        targetId: row.targetId,
        ipAddress: row.ipAddress,
        userAgent: row.userAgent,
        metadata: row.metadata,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  private toItemSummary(row: AdminItemSummaryRow): AdminItemSummary {
    const imgBase = this.config.IMG_PUBLIC_BASE.replace(/\/$/, '');
    return {
      id: row.id,
      title: row.title,
      priceThb: row.priceThb,
      categoryId: row.categoryId,
      dormBuildingId: row.dormBuildingId,
      status: row.status,
      phase: row.phase,
      sellerId: row.sellerId,
      sellerName: row.sellerName,
      legalHold: row.legalHold,
      legalHoldReason: row.legalHoldReason,
      legalHoldSince: row.legalHoldSince ? row.legalHoldSince.toISOString() : null,
      removalReason: row.removalReason,
      openReportCount: row.openReportCount,
      publishedAt: row.publishedAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      endedAt: row.endedAt ? row.endedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      coverImageBaseUrl: row.coverImageId ? `${imgBase}/items/${row.id}/${row.coverImageId}` : '',
    };
  }

  private toAdminUser(row: AdminUserRow): AdminUser {
    const imgBase = this.config.IMG_PUBLIC_BASE.replace(/\/$/, '');
    return {
      id: row.id,
      name: row.name,
      googleShortName: row.googleShortName,
      role: row.role,
      status: row.status,
      isChulaVerified: row.isChulaVerified,
      createdAt: row.createdAt.toISOString(),
      lastActiveAt: row.lastActiveAt ? row.lastActiveAt.toISOString() : null,
      liveListings: row.liveListings,
      listingsRemovedByAdmin: row.listingsRemovedByAdmin,
      upheldReports: row.upheldReports,
      avatarUrl: row.avatarObjectKey ? `${imgBase}/${row.avatarObjectKey}` : null,
      bannedReason: row.bannedReason,
    };
  }
}
