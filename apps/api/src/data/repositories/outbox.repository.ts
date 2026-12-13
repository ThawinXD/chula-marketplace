import type { Db, JsonValue, Tx } from '@chula-marketplace/db';
import type { OutboxTopic } from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

type Executor = Db | Tx;

export interface ClaimedOutboxRow {
  id: string;
  topic: OutboxTopic;
  payload: Record<string, JsonValue>;
  attempts: number;
}

@Injectable()
export class OutboxRepository {
  async enqueue(tx: Tx, topic: OutboxTopic, payload: Record<string, JsonValue>): Promise<void> {
    await tx.insertInto('outbox').values({ topic, payload }).execute();
  }

  /**
   * Claims up to `limit` due outbox rows using FOR UPDATE SKIP LOCKED and extends
   * their visibility lease by 5 minutes so dispatching can happen outside any DB transaction.
   */
  async claimDueBatch(tx: Tx, limit = 50): Promise<ClaimedOutboxRow[]> {
    const result = await sql<ClaimedOutboxRow>`
      WITH due AS (
        SELECT id
        FROM outbox
        WHERE done_at IS NULL
          AND next_attempt_at <= NOW()
        ORDER BY id
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE outbox o
      SET next_attempt_at = NOW() + INTERVAL '5 minutes'
      FROM due
      WHERE o.id = due.id
      RETURNING o.id, o.topic, o.payload, o.attempts
    `.execute(tx);
    return result.rows.sort((a, b) => {
      const aId = BigInt(a.id);
      const bId = BigInt(b.id);
      return aId < bId ? -1 : aId > bId ? 1 : 0;
    });
  }

  async markDone(db: Executor, id: string): Promise<void> {
    await db
      .updateTable('outbox')
      .set({ done_at: sql`NOW()`, last_error: null })
      .where('id', '=', id)
      .execute();
  }

  async recordFailure(db: Executor, id: string, message: string): Promise<void> {
    await sql`
      UPDATE outbox
      SET attempts = LEAST(attempts::int + 1, 32767)::smallint,
          last_error = LEFT(${message}, 500),
          next_attempt_at = NOW() + LEAST(POWER(2, LEAST(attempts, 10)) * INTERVAL '30 seconds', INTERVAL '6 hours')
      WHERE id = ${id}
    `.execute(db);
  }
}
