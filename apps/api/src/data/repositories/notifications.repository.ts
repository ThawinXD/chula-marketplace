import type { Db, Tx } from '@chula-marketplace/db';
import type { ItemStatus, NotificationKind, RemovalReason } from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

type Executor = Db | Tx;

export interface NotificationExportRow {
  kind: NotificationKind;
  itemId: string;
  createdAt: Date;
  readAt: Date | null;
}

export interface NotificationRow {
  id: string;
  kind: NotificationKind;
  itemId: string;
  itemTitle: string;
  itemStatus: ItemStatus;
  itemExpiresAt: Date;
  itemRemovalReason: RemovalReason | null;
  createdAt: Date;
  readAt: Date | null;
}

@Injectable()
export class NotificationsRepository {
  /** One notice per listing. The caller must already hold each listing's row lock. */
  async insertForItems(tx: Tx, kind: NotificationKind, itemIds: readonly string[]): Promise<void> {
    if (itemIds.length === 0) return;
    await tx
      .insertInto('notifications')
      .values(itemIds.map((item_id) => ({ item_id, kind })))
      .execute();
  }

  async listNewestForSeller(
    db: Executor,
    sellerId: string,
    limit: number,
  ): Promise<NotificationRow[]> {
    return db
      .selectFrom('notifications as n')
      .innerJoin('items as i', 'i.id', 'n.item_id')
      .select([
        'n.id',
        'n.kind',
        'n.item_id as itemId',
        'i.title as itemTitle',
        'i.status as itemStatus',
        'i.expires_at as itemExpiresAt',
        'i.removal_reason as itemRemovalReason',
        'n.created_at as createdAt',
        'n.read_at as readAt',
      ])
      .where('i.seller_id', '=', sellerId)
      .orderBy('n.created_at', 'desc')
      .orderBy('n.id', 'desc')
      .limit(limit)
      .execute();
  }

  async countUnreadForSeller(db: Executor, sellerId: string, limit: number): Promise<number> {
    const res = await sql<{ count: number }>`
      SELECT COUNT(*) FILTER (WHERE read_at IS NULL)::int AS count
      FROM (
        SELECT n.read_at
        FROM notifications n
        JOIN items i ON i.id = n.item_id
        WHERE i.seller_id = ${sellerId}
        ORDER BY n.created_at DESC, n.id DESC
        LIMIT ${limit}
      ) newest
    `.execute(db);
    return res.rows[0]?.count ?? 0;
  }

  async markReadForSeller(db: Executor, sellerId: string, ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    await sql`
      UPDATE notifications n
      SET read_at = NOW()
      FROM items i
      WHERE n.item_id = i.id
        AND i.seller_id = ${sellerId}
        AND n.id = ANY(${[...ids]}::uuid[])
        AND n.read_at IS NULL
    `.execute(db);
  }

  async listForSellerExport(db: Executor, sellerId: string): Promise<NotificationExportRow[]> {
    return db
      .selectFrom('notifications as n')
      .innerJoin('items as i', 'i.id', 'n.item_id')
      .select([
        'n.kind',
        'n.item_id as itemId',
        'n.created_at as createdAt',
        'n.read_at as readAt',
      ])
      .where('i.seller_id', '=', sellerId)
      .orderBy('n.created_at', 'desc')
      .orderBy('n.id', 'desc')
      .execute();
  }
}
