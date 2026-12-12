import type { Db } from '@chula-marketplace/db';
import type { ItemStatus } from '@chula-marketplace/shared';
import { BUCKETS } from '@chula-marketplace/storage';
import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import type { Config } from '../common/config.ts';
import { systemContext } from '../common/request-context.ts';
import { CONFIG, DB, PINO_LOGGER } from '../common/tokens.ts';
import { CloudflareAdapter } from '../data/adapters/cloudflare.adapter.ts';
import { StorageAdapter } from '../data/adapters/storage.adapter.ts';
import { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import { AvatarsRepository } from '../data/repositories/avatars.repository.ts';
import {
  ImagesRepository,
  type PendingItemImageRow,
} from '../data/repositories/images.repository.ts';

function purgeReasonForStatus(status: ItemStatus): string {
  switch (status) {
    case 'PURGED':
      return 'EXPIRED_3D';
    case 'SOLD':
      return 'SOLD';
    case 'REMOVED':
      return 'REMOVED';
    case 'REMOVED_BY_ADMIN':
      return 'REMOVED_BY_ADMIN';
    default:
      return 'REPLACED';
  }
}

@Injectable()
export class PurgeService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(PINO_LOGGER) private readonly logger: Logger,
    private readonly imagesRepo: ImagesRepository,
    private readonly avatarsRepo: AvatarsRepository,
    private readonly accessLogsRepo: AccessLogsRepository,
    private readonly storage: StorageAdapter,
    private readonly cloudflare: CloudflareAdapter,
  ) {}

  /** Best-effort immediate purge after ending or editing a listing; failed rows stay PENDING for retries. */
  async purgeItemNow(itemId: string): Promise<void> {
    try {
      await this.processItemImagesBatch({ limit: 100, itemId });
    } catch (error) {
      this.logger.warn(
        { err: error instanceof Error ? error.message : String(error), itemId },
        'Immediate image purge failed; worker loop will retry',
      );
    }
  }

  /** Best-effort immediate purge after replacing or removing a profile photo. */
  async purgeAvatarNow(avatarId: string): Promise<void> {
    try {
      await this.processAvatarsBatch({ limit: 10, avatarId });
    } catch (error) {
      this.logger.warn(
        { err: error instanceof Error ? error.message : String(error), avatarId },
        'Immediate avatar purge failed; worker loop will retry',
      );
    }
  }

  /** Worker batch: processes up to 100 pending listing images, then up to 100 pending avatars. */
  async processBatch(): Promise<{ images: number; avatars: number }> {
    const images = await this.processItemImagesBatch({ limit: 100 });
    const avatars = await this.processAvatarsBatch({ limit: 100 });
    return { images, avatars };
  }

  private async processItemImagesBatch(options: { limit: number; itemId?: string }): Promise<number> {
    const imgBase = this.config.IMG_PUBLIC_BASE.replace(/\/$/, '');
    const sysCtx = systemContext('purge-worker');

    return this.db.transaction().execute(async (tx) => {
      const rows = await this.imagesRepo.claimPendingForPurge(tx, options);
      if (rows.length === 0) return 0;

      const keys = rows.flatMap((r) => [r.objectKey, r.thumbKey]);
      const failedKeys = new Set<string>();
      let storageError: string | null = null;

      try {
        const failed = await this.storage.deleteMany(BUCKETS.images, keys);
        for (const k of failed) failedKeys.add(k);
      } catch (error) {
        storageError = error instanceof Error ? error.message : 'storage delete failed';
        for (const k of keys) failedKeys.add(k);
      }

      const deletedKeys = keys.filter((k) => !failedKeys.has(k));
      let cdnPurged = true;
      let cdnError: string | null = null;
      if (deletedKeys.length > 0) {
        try {
          await this.cloudflare.purgeUrls(deletedKeys.map((k) => `${imgBase}/${k}`));
        } catch (error) {
          cdnPurged = false;
          cdnError = error instanceof Error ? error.message : 'CDN purge failed';
        }
      }

      const purgedByItem = new Map<string, { status: ItemStatus; count: number }>();
      for (const row of rows) {
        const ok = cdnPurged && !failedKeys.has(row.objectKey) && !failedKeys.has(row.thumbKey);
        if (ok) {
          await this.imagesRepo.markPurged(tx, row.id);
          const entry = purgedByItem.get(row.itemId);
          if (entry) entry.count += 1;
          else purgedByItem.set(row.itemId, { status: row.itemStatus, count: 1 });
        } else {
          const reason = storageError ?? cdnError ?? 'storage or CDN purge failed';
          await this.imagesRepo.recordPurgeFailure(tx, row.id, reason);
        }
      }

      for (const [itemId, info] of purgedByItem.entries()) {
        await this.accessLogsRepo.insert(tx, sysCtx, 'IMAGES_PURGED', {
          actorType: 'SYSTEM',
          actorId: null,
          targetId: itemId,
          metadata: {
            reason: purgeReasonForStatus(info.status),
            imageCount: info.count,
            cdnPurged,
          },
        });
      }

      return rows.length;
    });
  }

  private async processAvatarsBatch(options: { limit: number; avatarId?: string }): Promise<number> {
    const imgBase = this.config.IMG_PUBLIC_BASE.replace(/\/$/, '');
    const sysCtx = systemContext('purge-worker');

    return this.db.transaction().execute(async (tx) => {
      const rows = await this.avatarsRepo.claimPendingForPurge(tx, options);
      if (rows.length === 0) return 0;

      const keys = rows.map((r) => r.objectKey);
      const failedKeys = new Set<string>();
      let storageError: string | null = null;

      try {
        const failed = await this.storage.deleteMany(BUCKETS.images, keys);
        for (const k of failed) failedKeys.add(k);
      } catch (error) {
        storageError = error instanceof Error ? error.message : 'storage delete failed';
        for (const k of keys) failedKeys.add(k);
      }

      const deletedKeys = keys.filter((k) => !failedKeys.has(k));
      let cdnPurged = true;
      let cdnError: string | null = null;
      if (deletedKeys.length > 0) {
        try {
          await this.cloudflare.purgeUrls(deletedKeys.map((k) => `${imgBase}/${k}`));
        } catch (error) {
          cdnPurged = false;
          cdnError = error instanceof Error ? error.message : 'CDN purge failed';
        }
      }

      for (const row of rows) {
        const ok = cdnPurged && !failedKeys.has(row.objectKey);
        if (ok) {
          await this.avatarsRepo.markPurged(tx, row.id);
          await this.accessLogsRepo.insert(tx, sysCtx, 'IMAGES_PURGED', {
            actorType: 'SYSTEM',
            actorId: null,
            targetId: row.userId,
            metadata: {
              reason: 'AVATAR',
              imageCount: 1,
              cdnPurged,
            },
          });
        } else {
          const reason = storageError ?? cdnError ?? 'storage or CDN purge failed';
          await this.avatarsRepo.recordPurgeFailure(tx, row.id, reason);
        }
      }

      return rows.length;
    });
  }

  /** Helper used by tests or callers needing to inspect purge reason mapping. */
  static reasonForItemRow(row: Pick<PendingItemImageRow, 'itemStatus'>): string {
    return purgeReasonForStatus(row.itemStatus);
  }
}
