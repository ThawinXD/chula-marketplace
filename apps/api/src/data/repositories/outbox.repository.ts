import type { JsonValue, Tx } from '@chula-marketplace/db';
import type { OutboxTopic } from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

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

  async claimDueBatch(tx: Tx, limit = 50): Promise<ClaimedOutboxRow[]> {
    const result = await sql<ClaimedOutboxRow>`
      SELECT id, topic, payload, attempts
      FROM outbox
      WHERE done_at IS NULL
        AND next_attempt_at <= NOW()
      ORDER BY id
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    `.execute(tx);
    return result.rows;
  }

  async markDone(tx: Tx, id: string): Promise<void> {
    await tx
      .updateTable('outbox')
      .set({ done_at: sql`NOW()`, last_error: null })
      .where('id', '=', id)
      .execute();
  }

  async recordFailure(tx: Tx, id: string, message: string): Promise<void> {
    await sql`
      UPDATE outbox
      SET attempts = attempts + 1,
          last_error = LEFT(${message}, 500),
          next_attempt_at = NOW() + LEAST(POWER(2, attempts) * INTERVAL '30 seconds', INTERVAL '6 hours')
      WHERE id = ${id}
    `.execute(tx);
  }
}
