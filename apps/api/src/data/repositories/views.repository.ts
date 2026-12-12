import type { Db, Tx } from '@chula-marketplace/db';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

type Executor = Db | Tx;

@Injectable()
export class ViewsRepository {
  /** Increments the daily view counter only if the listing is currently live. */
  async incrementIfLive(db: Executor, itemId: string, utcDay: string): Promise<void> {
    await sql`
      INSERT INTO item_daily_views (item_id, day, views)
      SELECT id, ${utcDay}::date, 1
      FROM items
      WHERE id = ${itemId}
        AND status = 'ACTIVE'
        AND expires_at > NOW()
      ON CONFLICT (item_id, day) DO UPDATE
        SET views = item_daily_views.views + 1
    `.execute(db);
  }
}
