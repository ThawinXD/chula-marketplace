import type { Tx } from '@chula-marketplace/db';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

export interface PendingAvatarRow {
  id: string;
  userId: string;
  objectKey: string;
  purgeAttempts: number;
}

export interface InsertAvatarInput {
  id: string;
  userId: string;
  objectKey: string;
}

@Injectable()
export class AvatarsRepository {
  async insert(tx: Tx, input: InsertAvatarInput): Promise<void> {
    await tx
      .insertInto('user_avatars')
      .values({
        id: input.id,
        user_id: input.userId,
        object_key: input.objectKey,
      })
      .execute();
  }

  /** Marks any active (NONE) profile photo for this user as PENDING purge, returning affected IDs. */
  async markCurrentPending(tx: Tx, userId: string): Promise<string[]> {
    const rows = await tx
      .updateTable('user_avatars')
      .set({ purge_status: 'PENDING', next_attempt_at: sql`NOW()` })
      .where('user_id', '=', userId)
      .where('purge_status', '=', 'NONE')
      .returning('id')
      .execute();
    return rows.map((r) => r.id);
  }
  async claimPendingForPurge(
    tx: Tx,
    options: { limit: number; avatarId?: string },
  ): Promise<PendingAvatarRow[]> {
    const idFilter = options.avatarId ? sql`AND id = ${options.avatarId}` : sql``;
    const result = await sql<PendingAvatarRow>`
      WITH due AS (
        SELECT id
        FROM user_avatars
        WHERE purge_status = 'PENDING'
          AND next_attempt_at <= NOW()
          ${idFilter}
        ORDER BY next_attempt_at
        LIMIT ${options.limit}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE user_avatars ua
      SET next_attempt_at = NOW() + INTERVAL '5 minutes'
      FROM due
      WHERE ua.id = due.id
      RETURNING ua.id,
                ua.user_id AS "userId",
                ua.object_key AS "objectKey",
                ua.purge_attempts AS "purgeAttempts"
    `.execute(tx);
    return result.rows;
  }

  async markPurged(tx: Tx, id: string): Promise<void> {
    await tx
      .updateTable('user_avatars')
      .set({ purge_status: 'PURGED', purged_at: sql`NOW()`, last_error: null })
      .where('id', '=', id)
      .where('purge_status', '=', 'PENDING')
      .execute();
  }

  async recordPurgeFailure(tx: Tx, id: string, message: string): Promise<void> {
    await sql`
      UPDATE user_avatars
      SET purge_attempts = LEAST(purge_attempts::int + 1, 32767)::smallint,
          last_error = LEFT(${message}, 500),
          next_attempt_at = NOW() + LEAST(POWER(2, LEAST(purge_attempts, 9)) * INTERVAL '5 minutes', INTERVAL '24 hours')
      WHERE id = ${id}
        AND purge_status = 'PENDING'
    `.execute(tx);
  }
}
