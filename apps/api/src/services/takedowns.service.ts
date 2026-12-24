import type { Db } from '@chula-marketplace/db';
import type {
  TakedownCreateRequest,
  TakedownDecisionRequest,
  TakedownRequestItem,
} from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.ts';
import type { RequestContext } from '../common/request-context.ts';
import { DB } from '../common/tokens.ts';
import { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import { ImagesRepository } from '../data/repositories/images.repository.ts';
import { ItemsRepository } from '../data/repositories/items.repository.ts';
import { NotificationsRepository } from '../data/repositories/notifications.repository.ts';
import { OutboxRepository } from '../data/repositories/outbox.repository.ts';
import { ReportsRepository } from '../data/repositories/reports.repository.ts';
import {
  TakedownsRepository,
  type TakedownRow,
} from '../data/repositories/takedowns.repository.ts';
import { PurgeService } from './purge.service.ts';

function toTakedownItem(row: TakedownRow): TakedownRequestItem {
  return {
    id: row.id,
    code: row.code,
    receivedAt: row.receivedAt.toISOString(),
    channel: row.channel,
    requester: row.requester,
    grounds: row.grounds,
    reference: row.reference,
    itemId: row.itemId,
    itemTitle: row.itemTitle,
    status: row.status,
    rejectReason: row.rejectReason,
    recordedBy: row.recordedBy,
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class TakedownsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly takedownsRepo: TakedownsRepository,
    private readonly itemsRepo: ItemsRepository,
    private readonly imagesRepo: ImagesRepository,
    private readonly reportsRepo: ReportsRepository,
    private readonly outboxRepo: OutboxRepository,
    private readonly accessLogsRepo: AccessLogsRepository,
    private readonly purgeService: PurgeService,
    private readonly notificationsRepo: NotificationsRepository,
  ) {}

  async list(status: 'PENDING' | 'DECIDED'): Promise<{ takedowns: TakedownRequestItem[] }> {
    const rows = await this.takedownsRepo.listByStatus(this.db, status);
    return { takedowns: rows.map(toTakedownItem) };
  }

  async create(ctx: RequestContext, req: TakedownCreateRequest): Promise<TakedownRequestItem> {
    const adminId = ctx.actor!.userId;
    const row = await this.db.transaction().execute(async (tx) => {
      const title = await this.itemsRepo.findTitleById(tx, req.itemId);
      if (title === null) {
        throw new AppError('NOT_FOUND');
      }

      const inserted = await this.takedownsRepo.insert(tx, {
        itemId: req.itemId,
        itemTitle: title,
        receivedAt: new Date(req.receivedAt),
        channel: req.channel,
        requester: req.requester,
        grounds: req.grounds,
        reference: req.reference,
        recordedBy: adminId,
      });

      await this.accessLogsRepo.insert(tx, ctx, 'TAKEDOWN_REQUEST_RECEIVED', {
        targetId: inserted.id,
        metadata: {
          itemId: inserted.itemId,
          code: inserted.code,
          channel: inserted.channel,
          requester: inserted.requester,
          grounds: inserted.grounds,
        },
      });
      return inserted;
    });

    return toTakedownItem(row);
  }

  async decide(
    ctx: RequestContext,
    id: string,
    req: TakedownDecisionRequest,
  ): Promise<TakedownRequestItem> {
    const adminId = ctx.actor!.userId;
    let purgeItemId: string | null = null;

    const updated = await this.db.transaction().execute(async (tx) => {
      const existing = await this.takedownsRepo.findForUpdate(tx, id);
      if (!existing) {
        throw new AppError('NOT_FOUND');
      }
      if (existing.status !== 'PENDING') {
        throw new AppError('INVALID_STATE');
      }

      if (req.decision === 'REMOVE') {
        const item = await this.itemsRepo.findForUpdate(tx, existing.itemId);
        if (item && (item.status === 'ACTIVE' || item.status === 'UNDER_REVIEW')) {
          await this.itemsRepo.removeByAdmin(tx, item.id, 'LEGAL_TAKEDOWN');
          await this.reportsRepo.resolveOpenForItem(tx, item.id, 'UPHELD', adminId);
          if (!item.legalHold) {
            await this.imagesRepo.markPendingByItemId(tx, item.id);
            purgeItemId = item.id;
          }
          await this.accessLogsRepo.insert(tx, ctx, 'LISTING_REMOVED_BY_ADMIN', {
            targetId: item.id,
            metadata: { reason: 'LEGAL_TAKEDOWN', takedownCode: existing.code },
          });
          await this.outboxRepo.enqueue(tx, 'SEARCH_SYNC', { itemId: item.id });
          await this.outboxRepo.enqueue(tx, 'EMAIL_LISTING_REMOVED', { itemId: item.id });
          await this.notificationsRepo.insertForItems(tx, 'LISTING_REMOVED', [item.id]);
        }

        const decided = await this.takedownsRepo.markRemoved(tx, id, adminId);
        await this.accessLogsRepo.insert(tx, ctx, 'TAKEDOWN_DECIDED', {
          targetId: id,
          metadata: { decision: 'REMOVE', itemId: existing.itemId, code: existing.code },
        });
        return decided;
      }

      const decided = await this.takedownsRepo.markRejected(tx, id, adminId, req.rejectReason);
      await this.accessLogsRepo.insert(tx, ctx, 'TAKEDOWN_DECIDED', {
        targetId: id,
        metadata: {
          decision: 'REJECT',
          rejectReason: req.rejectReason,
          itemId: existing.itemId,
          code: existing.code,
        },
      });
      return decided;
    });

    if (purgeItemId) {
      await this.purgeService.purgeItemNow(purgeItemId);
    }

    return toTakedownItem(updated);
  }
}
