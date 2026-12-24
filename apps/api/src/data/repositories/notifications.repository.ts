import type { Db, Tx } from '@chula-marketplace/db';
import type { NotificationKind } from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';

type Executor = Db | Tx;

export interface NotificationExportRow {
  kind: NotificationKind;
  itemId: string;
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
