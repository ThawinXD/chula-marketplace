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
  async ping(db: Executor): Promise<boolean> {
    try {
      await sql`SELECT 1`.execute(db);
      return true;
    } catch {
      return false;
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
        .selectFrom('item_images')
        .select([
          sql<number>`COUNT(*)::int`.as('pending'),
          sql<number>`COUNT(*) FILTER (WHERE purge_attempts >= 10)::int`.as('stuck'),
        ])
        .where('purge_status', '=', 'PENDING')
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
