import type { Db } from '@chula-marketplace/db';
import { LIMITS } from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import type { Config } from '../common/config.ts';
import type { Limiters } from '../common/limiters.ts';
import { CONFIG, DB, EMAIL_SENDER, LIMITERS, PINO_LOGGER } from '../common/tokens.ts';
import { EmailVerificationCodes } from '../data/adapters/email-verification-code.ts';
import { PermanentEmailError, type EmailMessage, type EmailSender } from '../data/adapters/email.adapter.ts';
import { WebhookAlertAdapter } from '../data/adapters/webhook.adapter.ts';
import { ItemsRepository } from '../data/repositories/items.repository.ts';
import { NotificationEmailsRepository } from '../data/repositories/notification-emails.repository.ts';
import { OutboxRepository, type ClaimedOutboxRow } from '../data/repositories/outbox.repository.ts';
import { UsersRepository } from '../data/repositories/users.repository.ts';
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
    private readonly usersRepo: UsersRepository,
    private readonly notificationEmailsRepo: NotificationEmailsRepository,
    private readonly emailVerificationCodes: EmailVerificationCodes,
    @Inject(LIMITERS) private readonly limiters: Limiters,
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
        if (!ctx.sellerEmailExpiryReminders) {
          this.logOptedOut(row, 'EXPIRY_REMINDER', ctx.itemId);
          return;
        }
        const webBase = this.config.WEB_BASE_URL.replace(/\/$/, '');
        await this.sendEmail(row, {
          kind: 'EXPIRY_REMINDER',
          to: ctx.sellerEmail,
          recipientName: ctx.sellerName,
          userId: ctx.sellerId,
          category: 'expiry',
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
        if (!ctx.sellerEmailModerationNotices) {
          this.logOptedOut(row, 'LISTING_HIDDEN', ctx.itemId);
          return;
        }
        await this.sendEmail(row, {
          kind: 'LISTING_HIDDEN',
          to: ctx.sellerEmail,
          recipientName: ctx.sellerName,
          userId: ctx.sellerId,
          category: 'moderation',
          itemId: ctx.itemId,
          title: ctx.title,
          priceThb: ctx.priceThb,
        });
        return;
      }

      case 'EMAIL_LISTING_REMOVED': {
        const itemId = row.payload['itemId'];
        if (typeof itemId !== 'string') return;
        const ctx = await this.itemsRepo.findEmailContext(this.db, itemId);
        // Skip a seller who is no longer active, and a listing an admin has since put back.
        if (
          !ctx ||
          ctx.sellerStatus !== 'ACTIVE' ||
          !ctx.sellerEmail ||
          ctx.itemStatus !== 'REMOVED_BY_ADMIN' ||
          !ctx.removalReason ||
          ctx.removalReason === 'SELLER_BANNED'
        ) {
          return;
        }
        if (!ctx.sellerEmailModerationNotices) {
          this.logOptedOut(row, 'LISTING_REMOVED', ctx.itemId);
          return;
        }
        await this.sendEmail(row, {
          kind: 'LISTING_REMOVED',
          to: ctx.sellerEmail,
          recipientName: ctx.sellerName,
          userId: ctx.sellerId,
          category: 'moderation',
          itemId: ctx.itemId,
          title: ctx.title,
          priceThb: ctx.priceThb,
          removalReason: ctx.removalReason,
        });
        return;
      }

      case 'EMAIL_WELCOME': {
        const userId = row.payload['userId'];
        if (typeof userId !== 'string') return;
        const user = await this.usersRepo.findWelcomeEmailContext(this.db, userId);
        // Skip an account erased or banned before the email went out. The welcome email is sent
        // whatever the email preferences say: it goes once, at sign-up.
        if (!user || user.status !== 'ACTIVE' || !user.email) return;
        await this.sendEmail(row, {
          kind: 'WELCOME',
          to: user.email,
          recipientName: user.name,
          userId: user.userId,
          chulaVerified: user.isChulaVerified,
          maxActiveListings: this.config.MAX_ACTIVE_LISTINGS,
          listingDays: LIMITS.listingDays,
        });
        return;
      }

      case 'EMAIL_ADDRESS_CODE': {
        const verificationId = row.payload['verificationId'];
        if (typeof verificationId !== 'string') return;
        const ctx = await this.notificationEmailsRepo.findForSending(this.db, verificationId);
        if (!ctx || ctx.userStatus !== 'ACTIVE' || ctx.expiresAt <= new Date()) {
          return;
        }
        const sent = await this.sendEmail(row, {
          kind: 'ADDRESS_CODE',
          to: ctx.email,
          userId: ctx.userId,
          code: this.emailVerificationCodes.codeFor(verificationId),
          expiresAt: ctx.expiresAt,
        });
        if (sent) {
          // Use penalty so reaching the daily cap never throws and triggers a retry of an email already sent.
          await this.limiters.emailCode.penalty(ctx.userId, 1);
        } else {
          await this.notificationEmailsRepo.markSendFailed(this.db, verificationId);
        }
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

  /** The seller turned this kind of email off; the row is completed unsent. Never logs the address. */
  private logOptedOut(row: ClaimedOutboxRow, kind: EmailMessage['kind'], itemId: string): void {
    this.logger.info(
      { outboxId: row.id, topic: row.topic, kind, itemId, reason: 'opted_out' },
      'Email skipped: the seller turned this kind of email off',
    );
  }

  /**
   * Sends with the outbox row's ID as the idempotency key, so a retry after a lost response is not
   * sent twice. A permanent rejection (such as an invalid recipient) completes the row: retrying
   * can't help. Other failures propagate, and the row is retried with backoff.
   * Returns true when the provider accepted the email, false on permanent rejection.
   */
  private async sendEmail(row: ClaimedOutboxRow, message: EmailMessage): Promise<boolean> {
    try {
      await this.emailSender.send(message, { idempotencyKey: `outbox-${row.id}` });
      return true;
    } catch (error) {
      if (!(error instanceof PermanentEmailError)) throw error;
      this.logger.warn(
        {
          outboxId: row.id,
          topic: row.topic,
          kind: message.kind,
          status: error.status,
          providerError: error.providerError,
        },
        'Email rejected permanently by the provider; not retrying',
      );
      return false;
    }
  }
}
