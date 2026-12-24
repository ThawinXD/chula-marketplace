import type { Db } from '@chula-marketplace/db';
import type { DataExportResponse, ItemImageDetail } from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.ts';
import type { Config } from '../common/config.ts';
import type { RequestContext } from '../common/request-context.ts';
import { CONFIG, DB } from '../common/tokens.ts';
import { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import { ConsentsRepository } from '../data/repositories/consents.repository.ts';
import { ImagesRepository } from '../data/repositories/images.repository.ts';
import { ItemsRepository } from '../data/repositories/items.repository.ts';
import { NotificationsRepository } from '../data/repositories/notifications.repository.ts';
import { ReportsRepository } from '../data/repositories/reports.repository.ts';
import { SalesHistoryRepository } from '../data/repositories/sales-history.repository.ts';
import { SessionsRepository } from '../data/repositories/sessions.repository.ts';
import { UsersRepository } from '../data/repositories/users.repository.ts';
import { NotificationEmailService } from './notification-email.service.ts';

const ICT_OFFSET_MS = 7 * 3_600_000;

function formatIctDate(now: Date): string {
  return new Date(now.getTime() + ICT_OFFSET_MS).toISOString().slice(0, 10);
}

@Injectable()
export class ExportService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
    private readonly usersRepo: UsersRepository,
    private readonly itemsRepo: ItemsRepository,
    private readonly imagesRepo: ImagesRepository,
    private readonly sessionsRepo: SessionsRepository,
    private readonly consentsRepo: ConsentsRepository,
    private readonly reportsRepo: ReportsRepository,
    private readonly accessLogsRepo: AccessLogsRepository,
    private readonly salesRepo: SalesHistoryRepository,
    private readonly notificationEmailService: NotificationEmailService,
    private readonly notificationsRepo: NotificationsRepository,
  ) {}

  async exportUserData(
    ctx: RequestContext,
  ): Promise<{ data: DataExportResponse; filename: string }> {
    const userId = ctx.actor!.userId;
    const now = new Date();
    const imgBase = this.config.IMG_PUBLIC_BASE.replace(/\/$/, '');

    const [profileRow, listings, sales, sessions, consents, reports, accessLogs, notificationEmail, notifications] =
      await Promise.all([
        this.usersRepo.findExportProfile(this.db, userId),
        this.itemsRepo.listAllBySellerForExport(this.db, userId),
        this.salesRepo.listBySeller(this.db, userId),
        this.sessionsRepo.listAllByUserForExport(this.db, userId),
        this.consentsRepo.listByUserForExport(this.db, userId),
        this.reportsRepo.listFiledByUserForExport(this.db, userId),
        this.accessLogsRepo.listByActorForExport(this.db, userId),
        this.notificationEmailService.getState(userId),
        this.notificationsRepo.listForSellerExport(this.db, userId),
      ]);

    if (!profileRow) {
      throw new AppError('UNAUTHENTICATED');
    }

    const itemIds = listings.map((l) => l.id);
    const liveImages = await this.imagesRepo.listLiveByItemIds(this.db, itemIds);
    const imagesByItem = new Map<string, ItemImageDetail[]>();
    for (const img of liveImages) {
      const detail: ItemImageDetail = {
        id: img.id,
        baseUrl: `${imgBase}/items/${img.itemId}/${img.id}`,
        width: img.width,
        height: img.height,
      };
      const existing = imagesByItem.get(img.itemId);
      if (existing) existing.push(detail);
      else imagesByItem.set(img.itemId, [detail]);
    }

    await this.accessLogsRepo.insert(this.db, ctx, 'ACCOUNT_DATA_EXPORTED', {
      targetId: userId,
    });

    const avatarUrl = profileRow.uploadedAvatarKey
      ? `${imgBase}/${profileRow.uploadedAvatarKey}`
      : profileRow.googleAvatarUrl;

    const data: DataExportResponse = {
      generatedAt: now.toISOString(),
      profile: {
        email: profileRow.email,
        displayName: profileRow.displayName,
        publicName: profileRow.publicName,
        customName: profileRow.customName,
        avatarUrl,
        defaultDormBuildingId: profileRow.defaultDormBuildingId,
        defaultContactLinks: profileRow.defaultContactLinks,
        isChulaVerified: profileRow.isChulaVerified,
        createdAt: profileRow.createdAt.toISOString(),
        emailPreferences: {
          expiryReminders: profileRow.emailExpiryReminders,
          moderationNotices: profileRow.emailModerationNotices,
        },
        notificationEmail,
      },
      listings: listings.map((item) => ({
        id: item.id,
        title: item.title,
        description: item.description,
        priceThb: item.priceThb,
        categoryId: item.categoryId,
        dormBuildingId: item.dormBuildingId,
        status: item.status,
        removalReason: item.removalReason,
        contactLinks: item.contactLinks,
        publishedAt: item.publishedAt.toISOString(),
        expiresAt: item.expiresAt.toISOString(),
        endedAt: item.endedAt ? item.endedAt.toISOString() : null,
        createdAt: item.createdAt.toISOString(),
        images: imagesByItem.get(item.id) ?? [],
      })),
      salesHistory: sales.map((s) => ({
        title: s.title,
        priceThb: s.priceThb,
        soldAt: s.soldAt.toISOString(),
      })),
      sessions: sessions.map((s) => ({
        createdAt: s.createdAt.toISOString(),
        createdIp: s.createdIp,
        lastIp: s.lastIp,
        userAgent: s.userAgent,
        revokedAt: s.revokedAt ? s.revokedAt.toISOString() : null,
      })),
      acknowledgementsAndConsents: consents.map((c) => ({
        type: c.consentType,
        recordType: c.recordType,
        policyVersion: c.policyVersion,
        itemId: c.itemId,
        granted: c.granted,
        createdAt: c.createdAt.toISOString(),
      })),
      reportsFiled: reports.map((r) => ({
        itemId: r.itemId,
        reason: r.reason,
        details: r.details,
        createdAt: r.createdAt.toISOString(),
      })),
      accessLog: accessLogs.map((a) => ({
        eventType: a.eventType,
        targetId: a.targetId,
        ipAddress: a.ipAddress,
        createdAt: a.createdAt.toISOString(),
      })),
      notifications: notifications.map((n) => ({
        kind: n.kind,
        itemId: n.itemId,
        createdAt: n.createdAt.toISOString(),
        readAt: n.readAt ? n.readAt.toISOString() : null,
      })),
    };

    return {
      data,
      filename: `talad-hor-data-${formatIctDate(now)}.json`,
    };
  }
}
