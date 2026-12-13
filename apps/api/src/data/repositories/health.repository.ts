import type { Db, Tx } from '@chula-marketplace/db';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

type Executor = Db | Tx;

export interface OutboxHealthStats {
  backlog: number;
  oldestAgeSeconds: number;
}

export interface PurgeHealthStats {
  pending: number;
  stuck: number;
}

@Injectable()
export class HealthRepository {
  async ping(db: Executor, timeoutMs = 2_000): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        sql`SELECT 1`.execute(db),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Database ping timed out')), timeoutMs);
          timer.unref();
        }),
      ]);
      return true;
    } catch {
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async getOutboxStats(db: Executor): Promise<OutboxHealthStats> {
    const row = await db
      .selectFrom('outbox')
      .select([
        sql<number>`COUNT(*)::int`.as('backlog'),
        sql<number>`COALESCE(GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - MIN(created_at)))))::int, 0)`.as(
          'oldestAgeSeconds',
        ),
      ])
      .where('done_at', 'is', null)
      .executeTakeFirstOrThrow();
    return row;
  }

  async getPurgeStats(db: Executor): Promise<PurgeHealthStats> {
    const [images, avatars] = await Promise.all([
      db
        .selectFrom('item_images as ii')
        .innerJoin('items as i', 'i.id', 'ii.item_id')
        .select([
          sql<number>`COUNT(*)::int`.as('pending'),
          sql<number>`COUNT(*) FILTER (WHERE ii.purge_attempts >= 10)::int`.as('stuck'),
        ])
        .where('ii.purge_status', '=', 'PENDING')
        .where('i.legal_hold', '=', false)
        .executeTakeFirstOrThrow(),
      db
        .selectFrom('user_avatars')
        .select([
          sql<number>`COUNT(*)::int`.as('pending'),
          sql<number>`COUNT(*) FILTER (WHERE purge_attempts >= 10)::int`.as('stuck'),
        ])
        .where('purge_status', '=', 'PENDING')
        .executeTakeFirstOrThrow(),
    ]);

    return {
      pending: images.pending + avatars.pending,
      stuck: images.stuck + avatars.stuck,
    };
  }
}
