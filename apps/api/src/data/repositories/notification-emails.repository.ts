import type { Db, Tx } from '@chula-marketplace/db';
import type { UserStatus } from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

type Executor = Db | Tx;

export interface VerificationRow {
  id: string;
  userId: string;
  email: string;
  attempts: number;
  createdAt: Date;
  expiresAt: Date;
  sendFailedAt: Date | null;
}

export interface VerificationSendContext {
  userId: string;
  email: string;
  expiresAt: Date;
  userStatus: UserStatus;
}

@Injectable()
export class NotificationEmailsRepository {
  async findVerified(db: Executor, userId: string): Promise<string | null> {
    const row = await db
      .selectFrom('notification_emails')
      .select('email')
      .where('user_id', '=', userId)
      .executeTakeFirst();
    return row?.email ?? null;
  }

  async findVerification(db: Executor, userId: string): Promise<VerificationRow | null> {
    const row = await db
      .selectFrom('notification_email_verifications')
      .select([
        'id',
        'user_id as userId',
        'email',
        'attempts',
        'created_at as createdAt',
        'expires_at as expiresAt',
        'send_failed_at as sendFailedAt',
      ])
      .where('user_id', '=', userId)
      .executeTakeFirst();
    return row ?? null;
  }

  async replaceVerification(
    tx: Tx,
    row: { id: string; userId: string; email: string; ttlMinutes: number },
  ): Promise<VerificationRow> {
    const res = await sql<VerificationRow>`
      INSERT INTO notification_email_verifications (id, user_id, email, attempts, created_at, expires_at, send_failed_at)
      VALUES (${row.id}, ${row.userId}, ${row.email}, 0, NOW(), NOW() + make_interval(mins => ${row.ttlMinutes}), NULL)
      ON CONFLICT (user_id) DO UPDATE SET
        id = EXCLUDED.id,
        email = EXCLUDED.email,
        attempts = 0,
        created_at = EXCLUDED.created_at,
        expires_at = EXCLUDED.expires_at,
        send_failed_at = NULL
      RETURNING
        id,
        user_id AS "userId",
        email,
        attempts,
        created_at AS "createdAt",
        expires_at AS "expiresAt",
        send_failed_at AS "sendFailedAt"
    `.execute(tx);
    return res.rows[0]!;
  }

  async countWrongAttempt(tx: Tx, id: string): Promise<number> {
    const row = await tx
      .updateTable('notification_email_verifications')
      .set({ attempts: sql`attempts + 1` })
      .where('id', '=', id)
      .returning('attempts')
      .executeTakeFirstOrThrow();
    return row.attempts;
  }

  async deleteVerification(tx: Tx, userId: string): Promise<void> {
    await tx
      .deleteFrom('notification_email_verifications')
      .where('user_id', '=', userId)
      .execute();
  }

  async setVerified(tx: Tx, userId: string, email: string): Promise<void> {
    await tx
      .insertInto('notification_emails')
      .values({ user_id: userId, email, verified_at: sql`NOW()` })
      .onConflict((oc) =>
        oc.column('user_id').doUpdateSet({
          email: sql`EXCLUDED.email`,
          verified_at: sql`EXCLUDED.verified_at`,
        }),
      )
      .execute();
  }

  async deleteVerified(tx: Tx, userId: string): Promise<boolean> {
    const result = await tx
      .deleteFrom('notification_emails')
      .where('user_id', '=', userId)
      .executeTakeFirst();
    return Number(result.numDeletedRows) > 0;
  }

  async findForSending(
    db: Executor,
    verificationId: string,
  ): Promise<VerificationSendContext | null> {
    const row = await db
      .selectFrom('notification_email_verifications as v')
      .innerJoin('users as u', 'u.id', 'v.user_id')
      .select([
        'v.user_id as userId',
        'v.email',
        'v.expires_at as expiresAt',
        'u.status as userStatus',
      ])
      .where('v.id', '=', verificationId)
      .executeTakeFirst();
    return row ?? null;
  }

  async markSendFailed(db: Executor, verificationId: string): Promise<void> {
    await db
      .updateTable('notification_email_verifications')
      .set({ send_failed_at: sql`NOW()` })
      .where('id', '=', verificationId)
      .execute();
  }
}
