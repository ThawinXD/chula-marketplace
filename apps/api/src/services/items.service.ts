import { randomUUID } from 'node:crypto';
import type { Db } from '@chula-marketplace/db';
import {
  LIMITS,
  normalizeContactLinks,
  normalizeTags,
  phaseOf,
  type ContactLinks,
  type EditRequest,
  type EndOutcome,
  type ItemDetail,
  type MySalesResponse,
  type PublishRequest,
  type Quota,
  type SellerItem,
  type SellerTab,
} from '@chula-marketplace/shared';
import { BUCKETS } from '@chula-marketplace/storage';
import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import { AppError } from '../common/app-error.ts';
import type { Config } from '../common/config.ts';
import type { ViewDeduplicator } from '../common/limiters.ts';
import type { RequestContext } from '../common/request-context.ts';
import { CONFIG, DB, PINO_LOGGER, VIEW_DEDUP } from '../common/tokens.ts';
import { StorageAdapter } from '../data/adapters/storage.adapter.ts';
import { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import { ConsentsRepository } from '../data/repositories/consents.repository.ts';
import {
  ImagesRepository,
  type LiveItemImageRow,
} from '../data/repositories/images.repository.ts';
import {
  ItemsRepository,
  type SellerItemRow,
  type UpdateItemFieldsInput,
} from '../data/repositories/items.repository.ts';
import { MetaRepository } from '../data/repositories/meta.repository.ts';
import { OutboxRepository } from '../data/repositories/outbox.repository.ts';
import { ReportsRepository } from '../data/repositories/reports.repository.ts';
import { SalesHistoryRepository } from '../data/repositories/sales-history.repository.ts';
import { TagsRepository } from '../data/repositories/tags.repository.ts';
import { UsersRepository } from '../data/repositories/users.repository.ts';
import { ViewsRepository } from '../data/repositories/views.repository.ts';
import { ImagesService, type ProcessedListingImage } from './images.service.ts';
import { PurgeService } from './purge.service.ts';
import { UploadsService } from './uploads.service.ts';
import { assertActiveUser } from './user-assertions.ts';

@Injectable()
export class ItemsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(VIEW_DEDUP) private readonly viewDedup: ViewDeduplicator,
    @Inject(PINO_LOGGER) private readonly logger: Logger,
    private readonly usersRepo: UsersRepository,
    private readonly itemsRepo: ItemsRepository,
    private readonly imagesRepo: ImagesRepository,
    private readonly tagsRepo: TagsRepository,
    private readonly metaRepo: MetaRepository,
    private readonly consentsRepo: ConsentsRepository,
    private readonly accessLogsRepo: AccessLogsRepository,
    private readonly outboxRepo: OutboxRepository,
    private readonly reportsRepo: ReportsRepository,
    private readonly viewsRepo: ViewsRepository,
    private readonly storage: StorageAdapter,
    private readonly imagesService: ImagesService,
    private readonly purgeService: PurgeService,
    private readonly uploadsService: UploadsService,
    private readonly salesRepo: SalesHistoryRepository,
  ) {}

  /**
   * Photos per listing must be within the server's settings. An edit may keep the number of photos
   * a listing already has after the settings change, but may not move further outside them.
   */
  private assertImageCount(field: 'uploadIds' | 'images', count: number, currentCount?: number): void {
    let min = this.config.IMAGES_PER_LISTING_MIN;
    let max = this.config.IMAGES_PER_LISTING_MAX;
    if (currentCount !== undefined) {
      min = Math.min(min, currentCount);
      max = Math.max(max, currentCount);
    }
    if (count < min || count > max) {
      throw new AppError('VALIDATION_FAILED', { fields: { [field]: 'IMAGE_COUNT' }, min, max });
    }
  }

  async publish(ctx: RequestContext, req: PublishRequest): Promise<SellerItem> {
    const sellerId = ctx.actor!.userId;

    const contacts = normalizeContactLinks(req.contactLinks);
    if (!contacts.ok) {
      throw new AppError('VALIDATION_FAILED', { fields: contacts.fields });
    }
    const tagsRes = normalizeTags(req.tags);
    if (!tagsRes.ok) {
      throw new AppError('VALIDATION_FAILED', { fields: { tags: tagsRes.reason } });
    }

    this.assertImageCount('uploadIds', req.uploadIds.length);
    await this.assertValidLookups(req.categoryId, req.dormBuildingId);

    // Fast quota pre-check before doing sharp image work (authoritative locked check runs inside tx).
    const max = this.config.MAX_ACTIVE_LISTINGS;
    const preLive = await this.itemsRepo.countLiveBySeller(this.db, sellerId);
    if (preLive >= max) {
      throw new AppError('QUOTA_EXCEEDED', { live: preLive, max });
    }

    const itemId = randomUUID();
    const processed: ProcessedListingImage[] = [];
    try {
      for (const uploadId of req.uploadIds) {
        processed.push(await this.imagesService.processListingImage(sellerId, uploadId, itemId));
      }

      await this.db.transaction().execute(async (tx) => {
        // Lock order: user row first, then any item work.
        const user = await this.usersRepo.findForUpdateWithStatus(tx, sellerId);
        assertActiveUser(user);
        const live = await this.itemsRepo.countLiveBySeller(tx, sellerId);
        if (live >= max) {
          throw new AppError('QUOTA_EXCEEDED', { live, max });
        }

        await this.itemsRepo.insert(tx, {
          id: itemId,
          sellerId,
          categoryId: req.categoryId,
          dormBuildingId: req.dormBuildingId,
          title: req.title,
          description: req.description,
          priceThb: req.priceThb,
          contactLinks: contacts.value,
        });

        await this.imagesRepo.insertMany(
          tx,
          itemId,
          processed.map((img, i) => ({ ...img, displayOrder: i + 1 })),
        );
        await this.tagsRepo.replaceForItem(tx, itemId, tagsRes.value);

        await this.consentsRepo.insertContactVisibilityAck(tx, {
          userId: sellerId,
          itemId,
          privacyVersion: this.config.POLICY_PRIVACY_VERSION,
          ipAddress: ctx.client?.ip ?? null,
        });

        await this.accessLogsRepo.insert(tx, ctx, 'LISTING_CREATED', { targetId: itemId });

        if (req.saveContactsAsDefault) {
          await this.usersRepo.updateDefaultContactLinks(tx, sellerId, contacts.value);
          await this.accessLogsRepo.insert(tx, ctx, 'DEFAULT_CONTACTS_SAVED', {
            targetId: sellerId,
            metadata: { channels: Object.keys(contacts.value) },
          });
        }

        await this.outboxRepo.enqueue(tx, 'SEARCH_SYNC', { itemId });
      });
    } catch (error) {
      if (processed.length > 0) {
        void this.storage
          .deleteMany(
            BUCKETS.images,
            processed.flatMap((img) => [img.objectKey, img.thumbKey]),
          )
          .catch(() => undefined);
      }
      throw error;
    }

    // Best-effort cleanup of raw uploads after commit (1-day lifecycle rule cleans up any misses).
    this.uploadsService.consumeSlots(sellerId, req.uploadIds);
    void this.storage
      .deleteMany(
        BUCKETS.uploads,
        req.uploadIds.map((id) => `${sellerId}/${id}`),
      )
      .catch((error) => {
        this.logger.warn(
          { err: error instanceof Error ? error.message : String(error), itemId },
          'Best-effort deletion of raw uploads failed',
        );
      });

    return this.getMine(ctx, itemId);
  }

  async getPublicDetail(itemId: string): Promise<ItemDetail> {
    const row = await this.itemsRepo.findLiveDetailById(this.db, itemId);
    if (!row) {
      throw new AppError('NOT_FOUND');
    }

    const [images, tags] = await Promise.all([
      this.imagesRepo.listLiveByItemId(this.db, itemId),
      this.tagsRepo.listNamesByItemId(this.db, itemId),
    ]);

    return this.toItemDetail(row, images, tags);
  }

  async recordView(ctx: RequestContext, itemId: string): Promise<void> {
    const ip = ctx.client?.ip;
    if (!ip) return;
    const utcDay = new Date().toISOString().slice(0, 10);
    if (!this.viewDedup.recordIfNew(`${ip}:${itemId}:${utcDay}`)) {
      return;
    }
    await this.viewsRepo.incrementIfLive(this.db, itemId, utcDay);
  }

  async listMine(ctx: RequestContext, tab: SellerTab): Promise<{ items: SellerItem[]; quota: Quota }> {
    const sellerId = ctx.actor!.userId;
    const [rows, liveCount] = await Promise.all([
      this.itemsRepo.listBySellerAndTab(this.db, sellerId, tab),
      this.itemsRepo.countLiveBySeller(this.db, sellerId),
    ]);

    const itemIds = rows.map((r) => r.id);
    const [allImages, tagsByItem] = await Promise.all([
      this.imagesRepo.listLiveByItemIds(this.db, itemIds),
      this.tagsRepo.listNamesByItemIds(this.db, itemIds),
    ]);

    const imagesByItem = new Map<string, LiveItemImageRow[]>();
    for (const img of allImages) {
      const list = imagesByItem.get(img.itemId);
      if (list) list.push(img);
      else imagesByItem.set(img.itemId, [img]);
    }

    return {
      items: rows.map((row) =>
        this.toSellerItem(row, imagesByItem.get(row.id) ?? [], tagsByItem.get(row.id) ?? []),
      ),
      quota: {
        live: liveCount,
        max: this.config.MAX_ACTIVE_LISTINGS,
      },
    };
  }

  async getMine(ctx: RequestContext, itemId: string): Promise<SellerItem> {
    const sellerId = ctx.actor!.userId;
    const row = await this.itemsRepo.findOwnedById(this.db, itemId, sellerId);
    if (!row) {
      throw new AppError('NOT_FOUND');
    }

    const [images, tags] = await Promise.all([
      this.imagesRepo.listLiveByItemId(this.db, itemId),
      this.tagsRepo.listNamesByItemId(this.db, itemId),
    ]);
    return this.toSellerItem(row, images, tags);
  }

  async edit(ctx: RequestContext, itemId: string, req: EditRequest): Promise<SellerItem> {
    const sellerId = ctx.actor!.userId;

    let normalizedContacts: ContactLinks | undefined;
    if (req.contactLinks !== undefined) {
      const contacts = normalizeContactLinks(req.contactLinks);
      if (!contacts.ok) {
        throw new AppError('VALIDATION_FAILED', { fields: contacts.fields });
      }
      normalizedContacts = contacts.value;
    }

    let normalizedTags: string[] | undefined;
    if (req.tags !== undefined) {
      const tagsRes = normalizeTags(req.tags);
      if (!tagsRes.ok) {
        throw new AppError('VALIDATION_FAILED', { fields: { tags: tagsRes.reason } });
      }
      normalizedTags = tagsRes.value;
    }

    if (req.categoryId !== undefined || req.dormBuildingId !== undefined) {
      await this.assertValidLookups(req.categoryId, req.dormBuildingId ?? null);
    }

    // Validate no duplicate imageId or uploadId in the replacement list before processing uploads.
    const newUploadIds: string[] = [];
    if (req.images !== undefined) {
      const seenImageIds = new Set<string>();
      const seenUploadIds = new Set<string>();
      for (const entry of req.images) {
        if ('imageId' in entry) {
          if (seenImageIds.has(entry.imageId)) {
            throw new AppError('VALIDATION_FAILED', { fields: { images: 'DUPLICATE_IMAGE_ID' } });
          }
          seenImageIds.add(entry.imageId);
        } else {
          if (seenUploadIds.has(entry.uploadId)) {
            throw new AppError('VALIDATION_FAILED', { fields: { images: 'DUPLICATE_UPLOAD_ID' } });
          }
          seenUploadIds.add(entry.uploadId);
          newUploadIds.push(entry.uploadId);
        }
      }
    }

    // Fast ownership & live-state pre-check before sharp encoding when uploading new images.
    if (newUploadIds.length > 0) {
      const preItem = await this.itemsRepo.findOwnedById(this.db, itemId, sellerId);
      if (!preItem) {
        throw new AppError('NOT_FOUND');
      }
      if (phaseOf(preItem) !== 'LIVE') {
        throw new AppError('INVALID_STATE');
      }
      const preImages = await this.imagesRepo.listLiveByItemId(this.db, itemId);
      this.assertImageCount('images', req.images!.length, preImages.length);
    }

    // Process any newly uploaded images outside the transaction.
    const processedByUploadId = new Map<string, ProcessedListingImage>();
    let removedAnyImages = false;
    let itemLegalHold = false;
    try {
      for (const uploadId of newUploadIds) {
        processedByUploadId.set(
          uploadId,
          await this.imagesService.processListingImage(sellerId, uploadId, itemId),
        );
      }

      await this.db.transaction().execute(async (tx) => {
        const item = await this.itemsRepo.findOwnedForUpdate(tx, itemId, sellerId);
        if (!item) {
          throw new AppError('NOT_FOUND');
        }
        if (phaseOf(item) !== 'LIVE') {
          throw new AppError('INVALID_STATE');
        }
        itemLegalHold = item.legalHold;

        const changedFields: string[] = [];

        if (req.images !== undefined) {
          const existing = await this.imagesRepo.listLiveByItemId(tx, itemId);
          this.assertImageCount('images', req.images.length, existing.length);
          const existingIds = new Set(existing.map((img) => img.id));
          const keptIds = new Set<string>();

          for (const entry of req.images) {
            if ('imageId' in entry) {
              if (!existingIds.has(entry.imageId)) {
                throw new AppError('VALIDATION_FAILED', { fields: { images: 'UNKNOWN_IMAGE_ID' } });
              }
              keptIds.add(entry.imageId);
            }
          }

          const removedIds = existing.filter((img) => !keptIds.has(img.id)).map((img) => img.id);
          if (removedIds.length > 0) {
            await this.imagesRepo.markPendingByIds(tx, removedIds);
            removedAnyImages = true;
          }

          const toInsert: Array<ProcessedListingImage & { displayOrder: number }> = [];
          for (const [idx, entry] of req.images.entries()) {
            const displayOrder = idx + 1;
            if ('imageId' in entry) {
              await this.imagesRepo.updateDisplayOrder(tx, entry.imageId, displayOrder);
            } else {
              const img = processedByUploadId.get(entry.uploadId)!;
              toInsert.push({ ...img, displayOrder });
            }
          }
          await this.imagesRepo.insertMany(tx, itemId, toInsert);
          changedFields.push('images');
        }

        const fieldPatch: UpdateItemFieldsInput = {};
        if (req.title !== undefined) {
          fieldPatch.title = req.title;
          changedFields.push('title');
        }
        if (req.description !== undefined) {
          fieldPatch.description = req.description;
          changedFields.push('description');
        }
        if (req.priceThb !== undefined) {
          fieldPatch.priceThb = req.priceThb;
          changedFields.push('priceThb');
        }
        if (req.categoryId !== undefined) {
          fieldPatch.categoryId = req.categoryId;
          changedFields.push('categoryId');
        }
        if (req.dormBuildingId !== undefined) {
          fieldPatch.dormBuildingId = req.dormBuildingId;
          changedFields.push('dormBuildingId');
        }
        if (normalizedContacts !== undefined) {
          fieldPatch.contactLinks = normalizedContacts;
          changedFields.push('contactLinks');
        }

        if (normalizedTags !== undefined) {
          await this.tagsRepo.replaceForItem(tx, itemId, normalizedTags);
          changedFields.push('tags');
        }

        if (changedFields.length > 0) {
          await this.itemsRepo.updateFields(tx, itemId, fieldPatch);
        }

        await this.accessLogsRepo.insert(tx, ctx, 'LISTING_UPDATED', {
          targetId: itemId,
          metadata: { fields: changedFields },
        });
        await this.outboxRepo.enqueue(tx, 'SEARCH_SYNC', { itemId });
      });
    } catch (error) {
      if (processedByUploadId.size > 0) {
        void this.storage
          .deleteMany(
            BUCKETS.images,
            [...processedByUploadId.values()].flatMap((img) => [img.objectKey, img.thumbKey]),
          )
          .catch(() => undefined);
      }
      throw error;
    }

    if (newUploadIds.length > 0) {
      this.uploadsService.consumeSlots(sellerId, newUploadIds);
      void this.storage
        .deleteMany(
          BUCKETS.uploads,
          newUploadIds.map((id) => `${sellerId}/${id}`),
        )
        .catch(() => undefined);
    }
    if (removedAnyImages && !itemLegalHold) {
      await this.purgeService.purgeItemNow(itemId);
    }

    return this.getMine(ctx, itemId);
  }

  async renew(ctx: RequestContext, itemId: string): Promise<{ expiresAt: string }> {
    const sellerId = ctx.actor!.userId;
    const expiresAt = await this.db.transaction().execute(async (tx) => {
      // Lock order: user row first, then item row.
      const user = await this.usersRepo.findForUpdateWithStatus(tx, sellerId);
      assertActiveUser(user);
      const item = await this.itemsRepo.findOwnedForUpdate(tx, itemId, sellerId);
      if (!item) {
        throw new AppError('NOT_FOUND');
      }

      const phase = phaseOf(item);
      if (item.status === 'PURGED' || phase === 'DUE_FOR_PURGE') {
        throw new AppError('RENEW_WINDOW_CLOSED');
      }
      if (phase !== 'GRACE') {
        throw new AppError('RENEW_NOT_AVAILABLE');
      }

      const live = await this.itemsRepo.countLiveBySeller(tx, sellerId);
      const max = this.config.MAX_ACTIVE_LISTINGS;
      if (live >= max) {
        throw new AppError('QUOTA_EXCEEDED', { live, max });
      }

      const nextExpiresAt = await this.itemsRepo.renew(tx, itemId);
      await this.accessLogsRepo.insert(tx, ctx, 'LISTING_RENEWED', { targetId: itemId });
      await this.outboxRepo.enqueue(tx, 'SEARCH_SYNC', { itemId });
      return nextExpiresAt;
    });

    return { expiresAt: expiresAt.toISOString() };
  }

  async end(ctx: RequestContext, itemId: string, outcome: EndOutcome): Promise<void> {
    const sellerId = ctx.actor!.userId;
    let shouldPurge = false;

    await this.db.transaction().execute(async (tx) => {
      const item = await this.itemsRepo.findOwnedForUpdate(tx, itemId, sellerId);
      if (!item) {
        throw new AppError('NOT_FOUND');
      }
      // Do not allow sellers to bypass moderation/evidence purge while UNDER_REVIEW.
      if (item.status !== 'ACTIVE') {
        throw new AppError('INVALID_STATE');
      }

      await this.itemsRepo.end(tx, itemId, outcome);
      if (outcome === 'SOLD') {
        // The seller's sales history keeps the title, price and sold date after the item row goes.
        await this.salesRepo.recordSold(tx, itemId);
      }
      await this.reportsRepo.resolveOpenForItem(tx, itemId, 'DISMISSED', null);
      if (!item.legalHold) {
        await this.imagesRepo.markPendingByItemId(tx, itemId);
        shouldPurge = true;
      }

      await this.accessLogsRepo.insert(
        tx,
        ctx,
        outcome === 'SOLD' ? 'LISTING_SOLD' : 'LISTING_REMOVED',
        { targetId: itemId },
      );
      await this.outboxRepo.enqueue(tx, 'SEARCH_SYNC', { itemId });
    });

    if (shouldPurge) {
      await this.purgeService.purgeItemNow(itemId);
    }
  }

  /** The seller's own sales history, newest first: only title, price and sold date. */
  async listMySales(ctx: RequestContext): Promise<MySalesResponse> {
    const rows = await this.salesRepo.listBySeller(this.db, ctx.actor!.userId);
    return {
      sales: rows.map((r) => ({
        id: r.id,
        title: r.title,
        priceThb: r.priceThb,
        soldAt: r.soldAt.toISOString(),
      })),
    };
  }

  /**
   * Deletes one entry of the seller's own sales history. No access-log row: it removes only the
   * seller's private record and changes nothing anyone else sees.
   */
  async deleteMySale(ctx: RequestContext, id: string): Promise<void> {
    const deleted = await this.salesRepo.deleteOwned(this.db, id, ctx.actor!.userId);
    if (!deleted) {
      throw new AppError('NOT_FOUND');
    }
  }

  /**
   * Conditional grace-window claim used by the hourly job (and concurrency tests):
   * claims items expired >= 72h with FOR UPDATE SKIP LOCKED, marks images PENDING, and enqueues SEARCH_SYNC.
   */
  async claimGraceWindowExpiredBatch(limit = 100): Promise<string[]> {
    return this.db.transaction().execute(async (tx) => {
      const claimedIds = await this.itemsRepo.claimDueForPurge(tx, limit);
      if (claimedIds.length === 0) return [];
      await this.imagesRepo.markPendingByItemIds(tx, claimedIds);
      await this.reportsRepo.resolveOpenForItems(tx, claimedIds, 'DISMISSED', null);
      for (const itemId of claimedIds) {
        await this.outboxRepo.enqueue(tx, 'SEARCH_SYNC', { itemId });
      }
      return claimedIds;
    });
  }

  private async assertValidLookups(
    categoryId: number | undefined,
    dormBuildingId: number | null,
  ): Promise<void> {
    const fields: Record<string, string> = {};
    if (categoryId !== undefined) {
      const ok = await this.metaRepo.isActiveCategory(this.db, categoryId);
      if (!ok) fields['categoryId'] = 'UNKNOWN_CATEGORY';
    }
    if (dormBuildingId !== null) {
      const ok = await this.metaRepo.isActiveDormBuilding(this.db, dormBuildingId);
      if (!ok) fields['dormBuildingId'] = 'UNKNOWN_DORM_BUILDING';
    }
    if (Object.keys(fields).length > 0) {
      throw new AppError('VALIDATION_FAILED', { fields });
    }
  }

  private toItemDetail(
    row: {
      id: string;
      title: string;
      description: string;
      priceThb: number;
      categoryId: number;
      dormBuildingId: number | null;
      publishedAt: Date;
      expiresAt: Date;
      sellerVerified: boolean;
      sellerName: string | null;
      sellerAvatarObjectKey: string | null;
    },
    images: LiveItemImageRow[],
    tags: string[],
  ): ItemDetail {
    const imgBase = this.config.IMG_PUBLIC_BASE.replace(/\/$/, '');
    const mappedImages = images.map((img) => ({
      id: img.id,
      baseUrl: `${imgBase}/items/${row.id}/${img.id}`,
      width: img.width,
      height: img.height,
    }));

    return {
      id: row.id,
      title: row.title,
      description: row.description,
      priceThb: row.priceThb,
      categoryId: row.categoryId,
      dormBuildingId: row.dormBuildingId,
      coverImageBaseUrl: mappedImages[0]?.baseUrl ?? '',
      sellerVerified: row.sellerVerified,
      publishedAt: row.publishedAt.toISOString(),
      tags,
      expiresAt: row.expiresAt.toISOString(),
      images: mappedImages,
      sellerName: row.sellerName,
      sellerAvatarUrl: row.sellerAvatarObjectKey ? `${imgBase}/${row.sellerAvatarObjectKey}` : null,
    };
  }

  private toSellerItem(
    row: SellerItemRow,
    images: LiveItemImageRow[],
    tags: string[],
  ): SellerItem {
    const phase = phaseOf({ status: row.status, expiresAt: row.expiresAt });
    const graceEndsAt =
      phase === 'GRACE'
        ? new Date(row.expiresAt.getTime() + LIMITS.graceHours * 3_600_000).toISOString()
        : null;

    return {
      ...this.toItemDetail(row, images, tags),
      status: row.status,
      phase,
      contactLinks: row.contactLinks,
      renewCount: row.renewCount,
      graceEndsAt,
      endedAt: row.endedAt ? row.endedAt.toISOString() : null,
      removalReason: row.removalReason,
    };
  }
}
