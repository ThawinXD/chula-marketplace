import type { Db, Tx } from '@chula-marketplace/db';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

type Executor = Db | Tx;

@Injectable()
export class ItemsRepository {
  /** Counts listings that currently occupy a seller's active quota slot (ACTIVE and not expired). */
  async countLiveBySeller(db: Executor, sellerId: string): Promise<number> {
    const row = await db
      .selectFrom('items')
      .select(sql<number>`COUNT(*)::int`.as('count'))
      .where('seller_id', '=', sellerId)
      .where('status', '=', 'ACTIVE')
      .where(sql<boolean>`expires_at > NOW()`)
      .executeTakeFirstOrThrow();
    return row.count;
  }
}
