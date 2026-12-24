import type { Db } from '@chula-marketplace/db';
import {
  LIMITS,
  phaseOf,
  type MarkNotificationsReadRequest,
  type MarkNotificationsReadResponse,
  type NotificationItem,
  type NotificationsResponse,
} from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '../common/request-context.ts';
import { DB } from '../common/tokens.ts';
import { NotificationsRepository } from '../data/repositories/notifications.repository.ts';

const GRACE_WINDOW_MS = LIMITS.graceHours * 3_600_000;

@Injectable()
export class NotificationsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly notificationsRepo: NotificationsRepository,
  ) {}

  async list(ctx: RequestContext): Promise<NotificationsResponse> {
    const sellerId = ctx.actor!.userId;
    const rows = await this.notificationsRepo.listNewestForSeller(
      this.db,
      sellerId,
      LIMITS.notificationsShown,
    );
    const now = new Date();
    const notifications: NotificationItem[] = rows.map((row) => {
      const itemPhase = phaseOf({ status: row.itemStatus, expiresAt: row.itemExpiresAt }, now);
      const renewUntil =
        itemPhase === 'GRACE'
          ? new Date(row.itemExpiresAt.getTime() + GRACE_WINDOW_MS).toISOString()
          : null;
      const removalReason = row.kind === 'LISTING_REMOVED' ? row.itemRemovalReason : null;
      return {
        id: row.id,
        kind: row.kind,
        itemId: row.itemId,
        itemTitle: row.itemTitle,
        itemPhase,
        renewUntil,
        removalReason,
        createdAt: row.createdAt.toISOString(),
        read: row.readAt !== null,
      };
    });
    const unread = notifications.reduce((acc, n) => acc + (n.read ? 0 : 1), 0);
    return { notifications, unread };
  }

  async markRead(
    ctx: RequestContext,
    req: MarkNotificationsReadRequest,
  ): Promise<MarkNotificationsReadResponse> {
    const sellerId = ctx.actor!.userId;
    await this.notificationsRepo.markReadForSeller(this.db, sellerId, req.ids);
    const unread = await this.notificationsRepo.countUnreadForSeller(
      this.db,
      sellerId,
      LIMITS.notificationsShown,
    );
    return { unread };
  }
}
