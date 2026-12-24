import type { Db } from '@chula-marketplace/db';
import { UuidSchema } from '@chula-marketplace/shared';
import { BUCKETS } from '@chula-marketplace/storage';
import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import type { Config } from '../common/config.ts';
import { systemContext } from '../common/request-context.ts';
import { CONFIG, DB, PINO_LOGGER } from '../common/tokens.ts';
import { SearchAdapter, type SearchDocument } from '../data/adapters/search.adapter.ts';
import { StorageAdapter } from '../data/adapters/storage.adapter.ts';
import { WebhookAlertAdapter } from '../data/adapters/webhook.adapter.ts';
import { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import { AvatarsRepository } from '../data/repositories/avatars.repository.ts';
import { ConsentsRepository } from '../data/repositories/consents.repository.ts';
import { ImagesRepository } from '../data/repositories/images.repository.ts';
import { ItemsRepository } from '../data/repositories/items.repository.ts';
import { MaintenanceRepository } from '../data/repositories/maintenance.repository.ts';
import { NotificationsRepository } from '../data/repositories/notifications.repository.ts';
import { OutboxRepository } from '../data/repositories/outbox.repository.ts';
import { ReportsRepository } from '../data/repositories/reports.repository.ts';
import { UsersRepository } from '../data/repositories/users.repository.ts';
import { SessionsRepository } from '../data/repositories/sessions.repository.ts';
import { ItemsService } from './items.service.ts';
import { PurgeService } from './purge.service.ts';

const DAY_MS = 24 * 3_600_000;
const STALE_OUTBOX_ALERT_SECONDS = 15 * 60;
const REINDEX_RESYNC_MARGIN_MS = 10 * 60_000;

export interface HourlyJobSummary {
  remindersEnqueued: number;
  itemsPurgedClaimed: number;
}

export interface NightlyStepResult {
  step: string;
  ok: boolean;
  details?: Record<string, unknown>;
  error?: string;
}

export interface NightlyJobSummary {
  results: NightlyStepResult[];
  failedSteps: string[];
}

export interface ReapplyErasuresSummary {
  reappliedUserIds: string[];
  removedItemIds: string[];
}

@Injectable()
export class JobsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(PINO_LOGGER) private readonly logger: Logger,
    private readonly maintenanceRepo: MaintenanceRepository,
    private readonly itemsRepo: ItemsRepository,
    private readonly imagesRepo: ImagesRepository,
    private readonly avatarsRepo: AvatarsRepository,
    private readonly usersRepo: UsersRepository,
    private readonly sessionsRepo: SessionsRepository,
    private readonly consentsRepo: ConsentsRepository,
    private readonly outboxRepo: OutboxRepository,
    private readonly reportsRepo: ReportsRepository,
    private readonly accessLogsRepo: AccessLogsRepository,
    private readonly searchAdapter: SearchAdapter,
    private readonly storage: StorageAdapter,
    private readonly webhookAlert: WebhookAlertAdapter,
    private readonly itemsService: ItemsService,
    private readonly purgeService: PurgeService,
    private readonly notificationsRepo: NotificationsRepository,
  ) {}

  /**
   * Hourly job (runs as app_api):
   * 1. Claims expired-in-grace listings that haven't received a reminder yet and enqueues EMAIL_EXPIRY_REMINDER.
   * 2. Claims listings past the 72-hour grace window, marks images PENDING, and enqueues SEARCH_SYNC.
   */
  async runHourly(): Promise<HourlyJobSummary> {
    let remindersEnqueued = 0;
    while (true) {
      const claimed = await this.db.transaction().execute(async (tx) => {
        const ids = await this.maintenanceRepo.claimExpiryReminderBatch(tx, 200);
        for (const itemId of ids) {
          await this.outboxRepo.enqueue(tx, 'EMAIL_EXPIRY_REMINDER', { itemId });
        }
        await this.notificationsRepo.insertForItems(tx, 'LISTING_EXPIRED', ids);
        return ids.length;
      });
      remindersEnqueued += claimed;
      if (claimed < 200) break;
    }

    let itemsPurgedClaimed = 0;
    while (true) {
      const claimed = await this.itemsService.claimGraceWindowExpiredBatch(100);
      itemsPurgedClaimed += claimed.length;
      if (claimed.length < 100) break;
    }

    return { remindersEnqueued, itemsPurgedClaimed };
  }

  /**
   * Nightly maintenance job (runs as app_owner): executes all 14 independent steps.
   * Each step runs in its own transaction and logs its counts; one failure never blocks the rest.
   */
  async runNightly(options: { orphanMinAgeMs?: number } = {}): Promise<NightlyJobSummary> {
    const orphanMinAgeMs = options.orphanMinAgeMs ?? DAY_MS;
    const results: NightlyStepResult[] = [];
    const failedSteps: string[] = [];

    const runStep = async (
      step: string,
      fn: () => Promise<Record<string, unknown>>,
    ): Promise<void> => {
      try {
        const details = await fn();
        results.push({ step, ok: true, details });
        this.logger.info({ step, ...details }, 'Nightly maintenance step completed');
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        results.push({ step, ok: false, error: message });
        failedSteps.push(step);
        this.logger.error({ step, err: message }, 'Nightly maintenance step failed');
      }
    };

    // 1. Log partitions
    await runStep('log_partitions', async () => {
      await this.db.transaction().execute((tx) => this.maintenanceRepo.maintainAccessLogPartitions(tx));
      return { maintained: true };
    });

    // 2. Sessions
    await runStep('sessions', async () => {
      const deleted = await this.db
        .transaction()
        .execute((tx) =>
          this.maintenanceRepo.deleteStaleSessions(tx, this.config.SESSION_IDLE_DAYS),
        );
      return { deleted };
    });

    // 3. Ended listings (> 90 days, not under legal hold)
    await runStep('ended_listings', async () => {
      const deleted = await this.db
        .transaction()
        .execute((tx) => this.maintenanceRepo.deleteOldEndedListings(tx));
      return { deleted };
    });

    // 4. Erased accounts & erasure snapshots (> 90 days)
    await runStep('erased_accounts', async () => {
      return this.db
        .transaction()
        .execute((tx) => this.maintenanceRepo.deleteOldErasedAccounts(tx));
    });

    // 5. Analytics (> 30 days)
    await runStep('analytics', async () => {
      const deleted = await this.db
        .transaction()
        .execute((tx) => this.maintenanceRepo.deleteOldAnalytics(tx));
      return { deleted };
    });

    // 6. Done outbox rows (> 7 days)
    await runStep('outbox', async () => {
      const deleted = await this.db
        .transaction()
        .execute((tx) => this.maintenanceRepo.deleteOldDoneOutbox(tx));
      return { deleted };
    });

    // 7. Unused non-predefined tags
    await runStep('unused_tags', async () => {
      const deleted = await this.db
        .transaction()
        .execute((tx) => this.maintenanceRepo.deleteUnusedTags(tx));
      return { deleted };
    });

    // 8. Search reconcile: snapshot Meilisearch first, then Postgres, so newly published listings are never
    // seen as stale. Documents that aren't live in Postgres are queued for SEARCH_SYNC rather than deleted
    // here: a listing renewed after the Postgres read is indexed again by the outbox, and a delete sent
    // from here would land after that and remove it. The sync reads the current row, so it removes a stale
    // document and keeps a renewed one.
    await runStep('search_reconcile', async () => {
      const meiliIds = await this.searchAdapter.listAllDocumentIds();
      const { liveIds, recentlyUpdatedIds } =
        await this.maintenanceRepo.listLiveItemIdsForReconcile(this.db);
      const meiliSet = new Set(meiliIds);
      const staleIds = meiliIds.filter((id) => !liveIds.has(id));

      const toSync = new Set<string>(recentlyUpdatedIds);
      // An ID that isn't a UUID can't be a listing, and SEARCH_SYNC would fail on it for ever.
      const notListingIds: string[] = [];
      for (const id of staleIds) {
        if (UuidSchema.safeParse(id).success) toSync.add(id);
        else notListingIds.push(id);
      }
      if (notListingIds.length > 0) {
        await this.searchAdapter.deleteDocuments(notListingIds);
      }
      for (const liveId of liveIds) {
        if (!meiliSet.has(liveId)) toSync.add(liveId);
      }

      if (toSync.size > 0) {
        await this.db.transaction().execute(async (tx) => {
          for (const itemId of toSync) {
            await this.outboxRepo.enqueue(tx, 'SEARCH_SYNC', { itemId });
          }
        });
      }

      return {
        staleDocuments: staleIds.length,
        deletedNonListingDocuments: notListingIds.length,
        enqueuedSyncs: toSync.size,
      };
    });

    // 9. Orphaned Garage images (items/ and avatars/ older than 24h not retained as NONE/PENDING)
    await runStep('orphaned_images', async () => {
      const [{ itemKeys, avatarKeys }, storedItems, storedAvatars] = await Promise.all([
        this.maintenanceRepo.listRetainedStorageKeys(this.db),
        this.storage.list(BUCKETS.images, 'items/'),
        this.storage.list(BUCKETS.images, 'avatars/'),
      ]);

      const cutoff = Date.now() - orphanMinAgeMs;
      const orphanItemKeys = storedItems
        .filter((obj) => obj.lastModified.getTime() <= cutoff && !itemKeys.has(obj.key))
        .map((obj) => obj.key);
      const orphanAvatarKeys = storedAvatars
        .filter((obj) => obj.lastModified.getTime() <= cutoff && !avatarKeys.has(obj.key))
        .map((obj) => obj.key);

      const toDelete = [...orphanItemKeys, ...orphanAvatarKeys];
      const failed = await this.storage.deleteMany(BUCKETS.images, toDelete);
      if (failed.length > 0) {
        throw new Error(`Failed to delete ${failed.length} orphaned object(s)`);
      }
      return {
        deletedItemObjects: orphanItemKeys.length,
        deletedAvatarObjects: orphanAvatarKeys.length,
      };
    });

    // 10. Health alerts
    await runStep('health_alerts', async () => {
      const metrics = await this.maintenanceRepo.getStuckHealthMetrics(this.db);
      const needsAlert =
        metrics.stuckImages > 0 ||
        metrics.stuckAvatars > 0 ||
        metrics.stuckOutbox > 0 ||
        metrics.oldestPendingOutboxSeconds > STALE_OUTBOX_ALERT_SECONDS;

      if (needsAlert) {
        await this.webhookAlert.send({
          kind: 'NIGHTLY_HEALTH_ALERT',
          message: `stuckImages=${metrics.stuckImages} stuckAvatars=${metrics.stuckAvatars} stuckOutbox=${metrics.stuckOutbox} oldestOutboxSec=${metrics.oldestPendingOutboxSeconds}`,
        });
      }
      return { ...metrics, alertSent: needsAlert };
    });

    // 11. Takedown register retention (decided only)
    await runStep('takedown_register', async () => {
      const deleted = await this.db
        .transaction()
        .execute((tx) =>
          this.maintenanceRepo.deleteOldDecidedTakedowns(tx, this.config.TAKEDOWN_RETENTION_DAYS),
        );
      return { deleted };
    });

    // 12. Old announcements (> 365 days since ended/cancelled)
    await runStep('announcements', async () => {
      const deleted = await this.db
        .transaction()
        .execute((tx) => this.maintenanceRepo.deleteOldAnnouncements(tx));
      return { deleted };
    });

    // 13. Expired notification email verifications
    await runStep('email_verifications', async () => {
      const deleted = await this.db
        .transaction()
        .execute((tx) => this.maintenanceRepo.deleteExpiredEmailVerifications(tx));
      return { deleted };
    });

    // 14. Old in-website notifications (> 90 days)
    await runStep('notifications', async () => {
      const deleted = await this.db
        .transaction()
        .execute((tx) => this.maintenanceRepo.deleteOldNotifications(tx));
      return { deleted };
    });

    return { results, failedSteps };
  }

  /**
   * Full Meilisearch index rebuild from authoritative live rows in PostgreSQL, safe to run while the
   * API is serving. A listing that changes during the rebuild can be indexed from a read taken before
   * the change, and with the master key the outbox's syncs go to the index the swap replaces. So once
   * the rebuild is live, every listing changed since it began is queued for SEARCH_SYNC again.
   */
  async runReindex(batchSize = 500): Promise<{ indexed: number; resynced: number }> {
    // A transaction stamps updated_at with its start time, so a change that commits during the
    // rebuild can carry a time from before it began. API transactions last seconds (15 s statement
    // timeout, 30 s idle-in-transaction timeout); the margin covers them with room to spare.
    const startedAt = await this.maintenanceRepo.databaseNow(this.db);
    const resyncSince = new Date(startedAt.getTime() - REINDEX_RESYNC_MARGIN_MS);
    const imgBase = this.config.IMG_PUBLIC_BASE.replace(/\/$/, '');
    const db = this.db;
    const itemsRepo = this.itemsRepo;

    async function* generateBatches(): AsyncGenerator<SearchDocument[]> {
      let afterId: string | undefined;
      while (true) {
        const rows = await itemsRepo.listLiveSearchDocsBatch(db, batchSize, afterId);
        if (rows.length === 0) break;
        const docs: SearchDocument[] = [];
        for (const row of rows) {
          if (!row.coverImageId) continue;
          docs.push({
            id: row.id,
            title: row.title,
            description: row.description,
            tags: row.tags,
            priceThb: row.priceThb,
            categoryId: row.categoryId,
            dormBuildingId: row.dormBuildingId,
            status: row.status,
            expiresAtUnix: Math.floor(row.expiresAt.getTime() / 1000),
            publishedAtUnix: Math.floor(row.publishedAt.getTime() / 1000),
            sellerVerified: row.sellerVerified,
            coverImageBaseUrl: `${imgBase}/items/${row.id}/${row.coverImageId}`,
          });
        }
        if (docs.length > 0) yield docs;
        if (rows.length < batchSize) break;
        afterId = rows[rows.length - 1]!.id;
      }
    }

    const indexed = await this.searchAdapter.rebuildIndex(generateBatches());

    const changedIds = await this.itemsRepo.listIdsUpdatedSince(this.db, resyncSince);
    if (changedIds.length > 0) {
      await this.db.transaction().execute(async (tx) => {
        for (const itemId of changedIds) {
          await this.outboxRepo.enqueue(tx, 'SEARCH_SYNC', { itemId });
        }
      });
    }
    return { indexed, resynced: changedIds.length };
  }

  /**
   * Re-applies account erasure after a database restore (runs as app_owner):
   * finds every row in `erasures` whose `users` row still exists and is not DELETED,
   * runs the erasure transaction (minus INSERT INTO erasures), logs ACCOUNT_DELETED with
   * metadata.reapplied = true, and immediately purges unheld media.
   */
  async runReapplyErasures(): Promise<ReapplyErasuresSummary> {
    const userIds = await this.maintenanceRepo.listUnappliedErasureUserIds(this.db);
    const sysCtx = systemContext('reapply-erasures');
    const reappliedUserIds: string[] = [];
    const allRemovedItemIds: string[] = [];

    for (const userId of userIds) {
      const { applied, removedItemIds, purgeItemIds, purgeAvatarIds } = await this.db
        .transaction()
        .execute(async (tx) => {
          const user = await this.usersRepo.findForUpdateWithStatus(tx, userId);
          if (!user || user.status === 'DELETED') {
            return { applied: false, removedItemIds: [], purgeItemIds: [], purgeAvatarIds: [] };
          }

          await this.sessionsRepo.revokeAllForUser(tx, userId);
          const removed = await this.itemsRepo.removeActiveForSellerErasure(tx, userId);
          await this.reportsRepo.resolveOpenForItems(tx, removed, 'DISMISSED', null);
          for (const itemId of removed) {
            await this.outboxRepo.enqueue(tx, 'SEARCH_SYNC', { itemId });
          }

          const itemsToPurge = await this.imagesRepo.markPendingForSellerErasure(tx, userId);
          const avatarsToPurge = await this.avatarsRepo.markCurrentPending(tx, userId);

          await this.consentsRepo.nullIpAddressesForUser(tx, userId);
          await this.usersRepo.scrubForErasure(tx, userId);
          await this.accessLogsRepo.insert(tx, sysCtx, 'ACCOUNT_DELETED', {
            actorType: 'SYSTEM',
            actorId: null,
            targetId: userId,
            metadata: { reapplied: true },
          });

          return {
            applied: true,
            removedItemIds: removed,
            purgeItemIds: itemsToPurge,
            purgeAvatarIds: avatarsToPurge,
          };
        });

      if (!applied) continue;
      reappliedUserIds.push(userId);
      allRemovedItemIds.push(...removedItemIds);

      for (const itemId of purgeItemIds) {
        await this.purgeService.purgeItemNow(itemId);
      }
      for (const avatarId of purgeAvatarIds) {
        await this.purgeService.purgeAvatarNow(avatarId);
      }
    }

    return { reappliedUserIds, removedItemIds: allRemovedItemIds };
  }
}
