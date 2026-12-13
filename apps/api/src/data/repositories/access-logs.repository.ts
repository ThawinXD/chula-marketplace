import type { Db, JsonValue, Tx } from '@chula-marketplace/db';
import type { AccessLogEventType, ActorType } from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { RequestContext } from '../../common/request-context.ts';

type Executor = Db | Tx;

export interface AccessLogExportRow {
  eventType: string;
  targetId: string | null;
  ipAddress: string | null;
  createdAt: Date;
}

export interface AdminAccessLogRow {
  id: string;
  eventType: string;
  actorType: string;
  actorId: string | null;
  targetId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface AdminAccessLogFilter {
  actorId?: string;
  targetId?: string;
  eventType?: string;
  from: Date;
  to: Date;
  limit: number;
}

export interface InsertAccessLogOptions {
  targetId?: string | null;
  actorType?: ActorType;
  actorId?: string | null;
  metadata?: Record<string, JsonValue>;
}

@Injectable()
export class AccessLogsRepository {
  /**
   * Appends one immutable Computer Crime Act / audit log entry inside the caller's transaction.
   * Never store contact link values or free-form user text in metadata.
   */
  async insert(
    db: Executor,
    ctx: RequestContext,
    eventType: AccessLogEventType,
    options: InsertAccessLogOptions = {},
  ): Promise<void> {
    const actorType: ActorType =
      options.actorType ?? (ctx.actor === null ? 'SYSTEM' : ctx.actor.role === 'ADMIN' ? 'ADMIN' : 'USER');
    const actorId =
      options.actorId !== undefined ? options.actorId : (ctx.actor?.userId ?? null);

    const metadata: Record<string, JsonValue> = {
      requestId: ctx.requestId,
      ...options.metadata,
    };

    await db
      .insertInto('access_logs')
      .values({
        event_type: eventType,
        actor_type: actorType,
        actor_id: actorId,
        target_id: options.targetId ?? null,
        ip_address: ctx.client?.ip ?? null,
        user_agent: ctx.client?.ua ?? null,
        metadata,
      })
      .execute();
  }

  /**
   * Returns true if this user had a counted (non-repeat) CONTACT_VIEWED for the item
   * within the last 24 hours. Only counted reveals open the 24-hour repeat window.
   */
  async hasRecentCountedContactReveal(
    db: Executor,
    userId: string,
    itemId: string,
  ): Promise<boolean> {
    const result = await sql<{ found: number }>`
      SELECT 1 AS found
      FROM access_logs
      WHERE actor_id = ${userId}
        AND target_id = ${itemId}
        AND event_type = 'CONTACT_VIEWED'
        AND created_at > NOW() - INTERVAL '24 hours'
        AND NOT (metadata ? 'repeat')
      LIMIT 1
    `.execute(db);
    return result.rows.length > 0;
  }

  async listByActorForExport(db: Executor, userId: string): Promise<AccessLogExportRow[]> {
    return db
      .selectFrom('access_logs')
      .select([
        'event_type as eventType',
        'target_id as targetId',
        'ip_address as ipAddress',
        'created_at as createdAt',
      ])
      .where('actor_id', '=', userId)
      .orderBy('created_at', 'desc')
      .execute();
  }

  async queryForAdmin(db: Executor, filter: AdminAccessLogFilter): Promise<AdminAccessLogRow[]> {
    const actorClause = filter.actorId ? sql`AND actor_id = ${filter.actorId}` : sql``;
    const targetClause = filter.targetId ? sql`AND target_id = ${filter.targetId}` : sql``;
    const eventClause = filter.eventType ? sql`AND event_type = ${filter.eventType}` : sql``;

    const res = await sql<AdminAccessLogRow>`
      SELECT id::text AS id,
             event_type AS "eventType",
             actor_type AS "actorType",
             actor_id AS "actorId",
             target_id AS "targetId",
             ip_address::text AS "ipAddress",
             user_agent AS "userAgent",
             metadata,
             created_at AS "createdAt"
      FROM access_logs
      WHERE created_at >= ${filter.from}
        AND created_at <= ${filter.to}
        ${actorClause}
        ${targetClause}
        ${eventClause}
      ORDER BY created_at DESC, id DESC
      LIMIT ${filter.limit}
    `.execute(db);
    return res.rows;
  }
}
