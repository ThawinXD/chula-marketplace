import type { Db, Tx } from '@chula-marketplace/db';
import type { UserRole, UserStatus } from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

type Executor = Db | Tx;

export interface ActiveSessionRow {
  sessionId: string;
  lastActiveAt: Date;
  sessionCreatedAt: Date;
  userId: string;
  role: UserRole;
  status: UserStatus;
  isChulaVerified: boolean;
  userCreatedAt: Date;
}

export interface CreateSessionInput {
  userId: string;
  tokenHash: string;
  createdIp: string;
  userAgent: string | null;
  maxDays: number;
}

export interface SessionListRow {
  id: string;
  createdIp: string;
  lastIp: string;
  userAgent: string | null;
  lastActiveAt: Date;
  createdAt: Date;
  expiresAt: Date;
}

export interface SessionExportRow {
  createdAt: Date;
  createdIp: string;
  lastIp: string;
  userAgent: string | null;
  revokedAt: Date | null;
}

@Injectable()
export class SessionsRepository {
  async create(tx: Tx, input: CreateSessionInput): Promise<{ id: string }> {
    return tx
      .insertInto('sessions')
      .values({
        user_id: input.userId,
        token_hash: input.tokenHash,
        created_ip: input.createdIp,
        last_ip: input.createdIp,
        user_agent: input.userAgent,
        expires_at: sql<Date>`NOW() + make_interval(days => ${input.maxDays})`,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
  }

  async findActiveByTokenHash(
    db: Executor,
    tokenHash: string,
    idleDays: number,
  ): Promise<ActiveSessionRow | null> {
    const row = await db
      .selectFrom('sessions as s')
      .innerJoin('users as u', 'u.id', 's.user_id')
      .select([
        's.id as sessionId',
        's.last_active_at as lastActiveAt',
        's.created_at as sessionCreatedAt',
        'u.id as userId',
        'u.role',
        'u.status',
        'u.is_chula_verified as isChulaVerified',
        'u.created_at as userCreatedAt',
      ])
      .where('s.token_hash', '=', tokenHash)
      .where('s.revoked_at', 'is', null)
      .where(sql<boolean>`s.expires_at > NOW()`)
      .where(sql<boolean>`s.last_active_at > NOW() - make_interval(days => ${idleDays})`)
      .executeTakeFirst();
    return row ?? null;
  }

  async touchLastActive(db: Executor, sessionId: string, ip: string | null): Promise<void> {
    const update = db
      .updateTable('sessions')
      .set(ip ? { last_active_at: sql`NOW()`, last_ip: ip } : { last_active_at: sql`NOW()` })
      .where('id', '=', sessionId);
    await update.execute();
  }

  async listActiveByUser(db: Executor, userId: string, idleDays: number): Promise<SessionListRow[]> {
    return db
      .selectFrom('sessions')
      .select([
        'id',
        'created_ip as createdIp',
        'last_ip as lastIp',
        'user_agent as userAgent',
        'last_active_at as lastActiveAt',
        'created_at as createdAt',
        'expires_at as expiresAt',
      ])
      .where('user_id', '=', userId)
      .where('revoked_at', 'is', null)
      .where(sql<boolean>`expires_at > NOW()`)
      .where(sql<boolean>`last_active_at > NOW() - make_interval(days => ${idleDays})`)
      .orderBy('last_active_at', 'desc')
      .execute();
  }

  async findRecentUserAgents(db: Executor, userId: string, days = 90): Promise<string[]> {
    const rows = await db
      .selectFrom('sessions')
      .select('user_agent as userAgent')
      .distinct()
      .where('user_id', '=', userId)
      .where('user_agent', 'is not', null)
      .where(sql<boolean>`created_at > NOW() - make_interval(days => ${days})`)
      .execute();
    return rows.map((r) => r.userAgent).filter((ua): ua is string => ua !== null);
  }

  async revokeById(db: Executor, sessionId: string): Promise<boolean> {
    const row = await db
      .updateTable('sessions')
      .set({ revoked_at: sql`NOW()` })
      .where('id', '=', sessionId)
      .where('revoked_at', 'is', null)
      .returning('id')
      .executeTakeFirst();
    return row !== undefined;
  }

  async revokeOwned(db: Executor, sessionId: string, userId: string): Promise<boolean> {
    const row = await db
      .updateTable('sessions')
      .set({ revoked_at: sql`NOW()` })
      .where('id', '=', sessionId)
      .where('user_id', '=', userId)
      .where('revoked_at', 'is', null)
      .returning('id')
      .executeTakeFirst();
    return row !== undefined;
  }

  async revokeOthers(db: Executor, userId: string, exceptSessionId: string): Promise<number> {
    const rows = await db
      .updateTable('sessions')
      .set({ revoked_at: sql`NOW()` })
      .where('user_id', '=', userId)
      .where('id', '!=', exceptSessionId)
      .where('revoked_at', 'is', null)
      .returning('id')
      .execute();
    return rows.length;
  }

  async revokeAllForUser(tx: Tx, userId: string): Promise<void> {
    await tx
      .updateTable('sessions')
      .set({ revoked_at: sql`NOW()` })
      .where('user_id', '=', userId)
      .where('revoked_at', 'is', null)
      .execute();
  }

  async listAllByUserForExport(db: Executor, userId: string): Promise<SessionExportRow[]> {
    return db
      .selectFrom('sessions')
      .select([
        'created_at as createdAt',
        'created_ip as createdIp',
        'last_ip as lastIp',
        'user_agent as userAgent',
        'revoked_at as revokedAt',
      ])
      .where('user_id', '=', userId)
      .orderBy('created_at', 'desc')
      .execute();
  }
}
