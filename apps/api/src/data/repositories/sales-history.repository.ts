import type { Db, Tx } from '@chula-marketplace/db';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

type Executor = Db | Tx;

export interface SaleRow {
  id: string;
  title: string;
  priceThb: number;
  soldAt: Date;
}

/**
 * The seller's private sales history: one row per listing marked SOLD, with only its title, price
 * and sold date. Erasure clears it through the `users_erasure_clears_sales_history` trigger.
 */
@Injectable()
export class SalesHistoryRepository {
  /**
   * Copies a listing that this transaction just marked SOLD into its seller's history, taking the
   * values from the item row. Does nothing if the item isn't SOLD or is already recorded.
   */
  async recordSold(tx: Tx, itemId: string): Promise<void> {
    await sql`
      INSERT INTO sales_history (id, seller_id, title, price_thb, sold_at)
      SELECT id, seller_id, title, price_thb, ended_at
      FROM items
      WHERE id = ${itemId} AND status = 'SOLD' AND ended_at IS NOT NULL
      ON CONFLICT (id) DO NOTHING
    `.execute(tx);
  }

  /** The seller's history, newest first. */
  async listBySeller(db: Executor, sellerId: string): Promise<SaleRow[]> {
    return db
      .selectFrom('sales_history')
      .select(['id', 'title', 'price_thb as priceThb', 'sold_at as soldAt'])
      .where('seller_id', '=', sellerId)
      .orderBy('sold_at', 'desc')
      .orderBy('id', 'desc')
      .execute();
  }

  /** Deletes one entry if it belongs to the seller; returns whether a row was deleted. */
  async deleteOwned(db: Executor, id: string, sellerId: string): Promise<boolean> {
    const result = await db
      .deleteFrom('sales_history')
      .where('id', '=', id)
      .where('seller_id', '=', sellerId)
      .executeTakeFirst();
    return Number(result.numDeletedRows) > 0;
  }
}
