import type { Db } from '@chula-marketplace/db';
import {
  LIMITS,
  phaseOf,
  type CreateReportRequest,
  type ReportCreatedResponse,
} from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.ts';
import { systemContext, type RequestContext } from '../common/request-context.ts';
import { DB } from '../common/tokens.ts';
import { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import { ItemsRepository } from '../data/repositories/items.repository.ts';
import { NotificationsRepository } from '../data/repositories/notifications.repository.ts';
import { OutboxRepository } from '../data/repositories/outbox.repository.ts';
import { ReportsRepository } from '../data/repositories/reports.repository.ts';
import { UsersRepository } from '../data/repositories/users.repository.ts';

@Injectable()
export class ReportsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly itemsRepo: ItemsRepository,
    private readonly usersRepo: UsersRepository,
    private readonly reportsRepo: ReportsRepository,
    private readonly accessLogsRepo: AccessLogsRepository,
    private readonly outboxRepo: OutboxRepository,
    private readonly notificationsRepo: NotificationsRepository,
  ) {}

  /**
   * Files a report against a live listing. Serializes reports per item via FOR UPDATE so
   * concurrent reports crossing the threshold produce exactly one auto-hide and admin alert.
   */
  async create(
    ctx: RequestContext,
    itemId: string,
    req: CreateReportRequest,
  ): Promise<ReportCreatedResponse> {
    const reporterId = ctx.actor!.userId;

    const id = await this.db.transaction().execute(async (tx) => {
      const item = await this.itemsRepo.findForUpdate(tx, itemId);
      if (!item || phaseOf(item) !== 'LIVE') {
        throw new AppError('NOT_FOUND');
      }
      if (item.sellerId === reporterId) {
        throw new AppError('FORBIDDEN');
      }

      const eligible = await this.usersRepo.isEligibleAutoHideReporter(tx, reporterId);
      const reportId = await this.reportsRepo.insertIfNew(tx, {
        itemId,
        reporterId,
        reason: req.reason,
        details: req.details && req.details.length > 0 ? req.details : null,
        countsTowardAutoHide: eligible,
      });
      if (!reportId) {
        throw new AppError('ALREADY_REPORTED');
      }

      await this.accessLogsRepo.insert(tx, ctx, 'REPORT_SUBMITTED', {
        targetId: itemId,
        metadata: { reason: req.reason },
      });

      const openEligible = await this.reportsRepo.countOpenEligible(tx, itemId);
      if (openEligible >= LIMITS.reportsToAutoHide) {
        await this.itemsRepo.markUnderReview(tx, itemId);
        // A system action: no actor, IP or user agent. The request ID ties it to the reporter's
        // REPORT_SUBMITTED row above, which keeps their IP under their own user ID.
        await this.accessLogsRepo.insert(tx, systemContext(ctx.requestId), 'LISTING_AUTO_HIDDEN', {
          targetId: itemId,
          metadata: { eligibleReports: openEligible },
        });
        await this.outboxRepo.enqueue(tx, 'SEARCH_SYNC', { itemId });
        await this.outboxRepo.enqueue(tx, 'EMAIL_LISTING_HIDDEN', { itemId });
        await this.notificationsRepo.insertForItems(tx, 'LISTING_HIDDEN', [itemId]);
        await this.outboxRepo.enqueue(tx, 'ADMIN_ALERT', {
          kind: 'LISTING_AUTO_HIDDEN',
          itemId,
          message: `Listing ${itemId} was automatically hidden after ${openEligible} eligible reports.`,
        });
      }

      return reportId;
    });

    return { id };
  }
}
