import type { Tx } from '@chula-marketplace/db';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

@Injectable()
export class ErasuresRepository {
  /**
   * Records an erasure snapshot before scrubbing the user's PII columns.
   * Uses INSERT without RETURNING because app_api has INSERT-only privileges on erasures.
   */
  async snapshotUser(tx: Tx, userId: string): Promise<void> {
    await sql`
      INSERT INTO erasures (user_id, google_id, email)
      SELECT id, google_id, email
      FROM users
      WHERE id = ${userId}
    `.execute(tx);
  }
}
