import type { Tx } from '@chula-marketplace/db';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

export interface PendingAvatarRow {
  id: string;
  userId: string;
  objectKey: string;
  purgeAttempts: number;
}

@Injectable()
export class AvatarsRepository {
  async claimPendingForPurge(
    tx: Tx,
    options: { limit: number; avatarId?: string },
  ): Promise<PendingAvatarRow[]> {
    const idFilter = options.avatarId ? sql`AND id = ${options.avatarId}` : sql``;
    const result = await sql<PendingAvatarRow>`
      SELECT id,
             user_id AS "userId",
             object_key AS "objectKey",
             purge_attempts AS "purgeAttempts"
      FROM user_avatars
      WHERE purge_status = 'PENDING'
        AND next_attempt_at <= NOW()
        ${idFilter}
      ORDER BY next_attempt_at
      LIMIT ${options.limit}
      FOR UPDATE SKIP LOCKED
    `.execute(tx);
    return result.rows;
  }

  async markPurged(tx: Tx, id: string): Promise<void> {
    await tx
      .updateTable('user_avatars')
      .set({ purge_status: 'PURGED', purged_at: sql`NOW()`, last_error: null })
      .where('id', '=', id)
      .execute();
  }

  async recordPurgeFailure(tx: Tx, id: string, message: string): Promise<void> {
    await sql`
      UPDATE user_avatars
      SET purge_attempts = purge_attempts + 1,
          last_error = LEFT(${message}, 500),
          next_attempt_at = NOW() + LEAST(POWER(2, purge_attempts) * INTERVAL '5 minutes', INTERVAL '24 hours')
      WHERE id = ${id}
    `.execute(tx);
  }
}
