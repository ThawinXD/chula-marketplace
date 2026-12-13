import type { Db, Tx } from '@chula-marketplace/db';
import type { ItemStatus, PurgeStatus } from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

type Executor = Db | Tx;

export interface InsertItemImageInput {
  id: string;
  objectKey: string;
  thumbKey: string;
  width: number;
  height: number;
  displayOrder: number;
}

export interface LiveItemImageRow {
  id: string;
  itemId: string;
  objectKey: string;
  thumbKey: string;
  width: number;
  height: number;
  displayOrder: number;
}

export interface AdminItemImageRow extends LiveItemImageRow {
  purgeStatus: PurgeStatus;
}

export interface PendingItemImageRow {
  id: string;
  itemId: string;
  objectKey: string;
  thumbKey: string;
  purgeAttempts: number;
  itemStatus: ItemStatus;
}

@Injectable()
export class ImagesRepository {
  async insertMany(tx: Tx, itemId: string, images: readonly InsertItemImageInput[]): Promise<void> {
    if (images.length === 0) return;
    await tx
      .insertInto('item_images')
      .values(
        images.map((img) => ({
          id: img.id,
          item_id: itemId,
          object_key: img.objectKey,
          thumb_key: img.thumbKey,
          width: img.width,
          height: img.height,
          display_order: img.displayOrder,
        })),
      )
      .execute();
  }

  async listLiveByItemId(db: Executor, itemId: string): Promise<LiveItemImageRow[]> {
    return db
      .selectFrom('item_images')
      .select([
        'id',
        'item_id as itemId',
        'object_key as objectKey',
        'thumb_key as thumbKey',
        'width',
        'height',
        'display_order as displayOrder',
      ])
      .where('item_id', '=', itemId)
      .where('purge_status', '=', 'NONE')
      .orderBy('display_order', 'asc')
      .execute();
  }

  /** Lists all images for an item (including PENDING/PURGED) for admin inspection. */
  async listAllByItemId(db: Executor, itemId: string): Promise<AdminItemImageRow[]> {
    return db
      .selectFrom('item_images')
      .select([
        'id',
        'item_id as itemId',
        'object_key as objectKey',
        'thumb_key as thumbKey',
        'width',
        'height',
        'display_order as displayOrder',
        'purge_status as purgeStatus',
      ])
      .where('item_id', '=', itemId)
      .orderBy('display_order', 'asc')
      .execute();
  }

  async listLiveByItemIds(db: Executor, itemIds: readonly string[]): Promise<LiveItemImageRow[]> {
    if (itemIds.length === 0) return [];
    return db
      .selectFrom('item_images')
      .select([
        'id',
        'item_id as itemId',
        'object_key as objectKey',
        'thumb_key as thumbKey',
        'width',
        'height',
        'display_order as displayOrder',
      ])
      .where('item_id', 'in', [...itemIds])
      .where('purge_status', '=', 'NONE')
      .orderBy('item_id', 'asc')
      .orderBy('display_order', 'asc')
      .execute();
  }

  async updateDisplayOrder(tx: Tx, imageId: string, displayOrder: number): Promise<void> {
    await tx
      .updateTable('item_images')
      .set({ display_order: displayOrder })
      .where('id', '=', imageId)
      .execute();
  }

  async markPendingByIds(tx: Tx, imageIds: readonly string[]): Promise<void> {
    if (imageIds.length === 0) return;
    await tx
      .updateTable('item_images')
      .set({ purge_status: 'PENDING', next_attempt_at: sql`NOW()` })
      .where('id', 'in', [...imageIds])
      .where('purge_status', '=', 'NONE')
      .execute();
  }

  async markPendingByItemId(tx: Tx, itemId: string): Promise<void> {
    await sql`
      UPDATE item_images
      SET purge_status = 'PENDING', next_attempt_at = NOW()
      WHERE item_id = ${itemId}
        AND purge_status = 'NONE'
        AND NOT (SELECT legal_hold FROM items WHERE id = ${itemId})
    `.execute(tx);
  }

  async markPendingByItemIds(tx: Tx, itemIds: readonly string[]): Promise<void> {
    if (itemIds.length === 0) return;
    await sql`
      UPDATE item_images ii
      SET purge_status = 'PENDING', next_attempt_at = NOW()
      FROM items i
      WHERE ii.item_id = ANY(${[...itemIds]}::uuid[])
        AND ii.purge_status = 'NONE'
        AND i.id = ii.item_id
        AND i.legal_hold = FALSE
    `.execute(tx);
  }

  /** Returns the subset of item IDs that currently have legal_hold = TRUE. */
  async findHeldItemIds(db: Executor, itemIds: readonly string[]): Promise<Set<string>> {
    if (itemIds.length === 0) return new Set();
    const rows = await db
      .selectFrom('items')
      .select('id')
      .where('id', 'in', [...itemIds])
      .where('legal_hold', '=', true)
      .execute();
    return new Set(rows.map((r) => r.id));
  }

  /** Resets next_attempt_at = NOW() for claimed PENDING images skipped due to a concurrent legal hold. */
  async resetPendingSchedule(tx: Tx, imageIds: readonly string[]): Promise<void> {
    if (imageIds.length === 0) return;
    await tx
      .updateTable('item_images')
      .set({ next_attempt_at: sql`NOW()` })
      .where('id', 'in', [...imageIds])
      .where('purge_status', '=', 'PENDING')
      .execute();
  }

  /**
   * Marks all non-held live images belonging to a seller as PENDING purge during account erasure.
   * Returns distinct affected item IDs so the caller can run immediate post-commit purges.
   */
  async markPendingForSellerErasure(tx: Tx, sellerId: string): Promise<string[]> {
    const result = await sql<{ itemId: string }>`
      UPDATE item_images ii
      SET purge_status = 'PENDING', next_attempt_at = NOW()
      FROM items i
      WHERE i.id = ii.item_id
        AND i.seller_id = ${sellerId}
        AND NOT i.legal_hold
        AND ii.purge_status = 'NONE'
      RETURNING ii.item_id AS "itemId"
    `.execute(tx);
    return [...new Set(result.rows.map((r) => r.itemId))];
  }

  /**
   * Claims due PENDING listing images for deletion using FOR UPDATE OF ii SKIP LOCKED
   * and sets a 5-minute lease so S3/CDN deletion runs outside any DB transaction.
   * Always skips items under legal hold.
   */
  async claimPendingForPurge(
    tx: Tx,
    options: { limit: number; itemId?: string },
  ): Promise<PendingItemImageRow[]> {
    const itemFilter = options.itemId ? sql`AND ii.item_id = ${options.itemId}` : sql``;
    const result = await sql<PendingItemImageRow>`
      WITH due AS (
        SELECT ii.id, i.status AS "itemStatus"
        FROM item_images ii
        JOIN items i ON i.id = ii.item_id
        WHERE ii.purge_status = 'PENDING'
          AND ii.next_attempt_at <= NOW()
          AND i.legal_hold = FALSE
          ${itemFilter}
        ORDER BY ii.next_attempt_at
        LIMIT ${options.limit}
        FOR UPDATE OF ii SKIP LOCKED
      )
      UPDATE item_images ii
      SET next_attempt_at = NOW() + INTERVAL '5 minutes'
      FROM due
      WHERE ii.id = due.id
      RETURNING ii.id,
                ii.item_id AS "itemId",
                ii.object_key AS "objectKey",
                ii.thumb_key AS "thumbKey",
                ii.purge_attempts AS "purgeAttempts",
                due."itemStatus"
    `.execute(tx);
    return result.rows;
  }

  async markPurged(tx: Tx, id: string): Promise<boolean> {
    const res = await sql<{ id: string }>`
      UPDATE item_images ii
      SET purge_status = 'PURGED',
          purged_at = NOW(),
          last_error = NULL
      FROM items i
      WHERE ii.id = ${id}
        AND ii.purge_status = 'PENDING'
        AND i.id = ii.item_id
        AND i.legal_hold = FALSE
      RETURNING ii.id
    `.execute(tx);
    return res.rows.length > 0;
  }

  async recordPurgeFailure(tx: Tx, id: string, message: string): Promise<void> {
    await sql`
      UPDATE item_images ii
      SET purge_attempts = LEAST(ii.purge_attempts::int + 1, 32767)::smallint,
          last_error = LEFT(${message}, 500),
          next_attempt_at = NOW() + LEAST(POWER(2, LEAST(ii.purge_attempts, 9)) * INTERVAL '5 minutes', INTERVAL '24 hours')
      FROM items i
      WHERE ii.id = ${id}
        AND ii.purge_status = 'PENDING'
        AND i.id = ii.item_id
        AND i.legal_hold = FALSE
    `.execute(tx);
  }
}
