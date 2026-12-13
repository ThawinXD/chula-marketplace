import type { Db } from '@chula-marketplace/db';
import { LIMITS } from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import type { Config } from '../common/config.ts';
import { CONFIG, DB, EMAIL_SENDER, PINO_LOGGER } from '../common/tokens.ts';
import type { EmailSender } from '../data/adapters/email.adapter.ts';
import { WebhookAlertAdapter } from '../data/adapters/webhook.adapter.ts';
import { ItemsRepository } from '../data/repositories/items.repository.ts';
import { OutboxRepository, type ClaimedOutboxRow } from '../data/repositories/outbox.repository.ts';
import { SearchService } from './search.service.ts';

@Injectable()
export class OutboxService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(EMAIL_SENDER) private readonly emailSender: EmailSender,
    @Inject(PINO_LOGGER) private readonly logger: Logger,
    private readonly outboxRepo: OutboxRepository,
    private readonly itemsRepo: ItemsRepository,
    private readonly searchService: SearchService,
    private readonly webhookAlert: WebhookAlertAdapter,
  ) {}

  /**
   * Claims up to 50 due outbox rows with FOR UPDATE SKIP LOCKED + a short visibility lease,
   * dispatches each topic outside any DB transaction, and commits each completion/retry independently.
   */
  async processBatch(limit = 50): Promise<number> {
    const rows = await this.db
      .transaction()
      .execute((tx) => this.outboxRepo.claimDueBatch(tx, limit));

    for (const row of rows) {
      try {
        await this.dispatch(row);
        await this.outboxRepo.markDone(this.db, row.id);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(
          { outboxId: row.id, topic: row.topic, attempts: row.attempts + 1, err: message },
          'Outbox handler failed; scheduling retry',
        );
        try {
          await this.outboxRepo.recordFailure(this.db, row.id, message);
        } catch (recordError) {
          this.logger.error(
            {
              outboxId: row.id,
              err: recordError instanceof Error ? recordError.message : String(recordError),
            },
            'Failed to persist outbox failure backoff',
          );
        }
      }
    }

    return rows.length;
  }

  private async dispatch(row: ClaimedOutboxRow): Promise<void> {
    switch (row.topic) {
      case 'SEARCH_SYNC': {
        const itemId = row.payload['itemId'];
        if (typeof itemId !== 'string') return;
        await this.searchService.syncItem(itemId);
        return;
      }

      case 'EMAIL_EXPIRY_REMINDER': {
        const itemId = row.payload['itemId'];
        if (typeof itemId !== 'string') return;
        const ctx = await this.itemsRepo.findEmailContext(this.db, itemId);
        // Personal data is read at send time: skip erased/inactive users or listings already renewed/ended.
        if (
          !ctx ||
          ctx.sellerStatus !== 'ACTIVE' ||
          !ctx.sellerEmail ||
          ctx.itemStatus !== 'ACTIVE' ||
          ctx.expiresAt > new Date()
        ) {
          return;
        }
        const webBase = this.config.WEB_BASE_URL.replace(/\/$/, '');
        await this.emailSender.send({
          kind: 'EXPIRY_REMINDER',
          to: ctx.sellerEmail,
          itemId: ctx.itemId,
          title: ctx.title,
          priceThb: ctx.priceThb,
          graceEndsAt: new Date(ctx.expiresAt.getTime() + LIMITS.graceHours * 3_600_000),
          renewUrl: `${webBase}/me/listings?tab=expired`,
        });
        return;
      }

      case 'EMAIL_LISTING_HIDDEN': {
        const itemId = row.payload['itemId'];
        if (typeof itemId !== 'string') return;
        const ctx = await this.itemsRepo.findEmailContext(this.db, itemId);
        if (!ctx || ctx.sellerStatus !== 'ACTIVE' || !ctx.sellerEmail || ctx.itemStatus !== 'UNDER_REVIEW') {
          return;
        }
        await this.emailSender.send({
          kind: 'LISTING_HIDDEN',
          to: ctx.sellerEmail,
          itemId: ctx.itemId,
          title: ctx.title,
          priceThb: ctx.priceThb,
        });
        return;
      }

      case 'ADMIN_ALERT': {
        const kind = typeof row.payload['kind'] === 'string' ? row.payload['kind'] : 'ALERT';
        const itemId = typeof row.payload['itemId'] === 'string' ? row.payload['itemId'] : undefined;
        const message = typeof row.payload['message'] === 'string' ? row.payload['message'] : '';
        await this.webhookAlert.send({ kind, itemId, message });
      }
    }
  }
}
