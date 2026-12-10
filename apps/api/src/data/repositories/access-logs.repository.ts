import type { Db, JsonValue, Tx } from '@chula-marketplace/db';
import type { AccessLogEventType, ActorType } from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '../../common/request-context.ts';

type Executor = Db | Tx;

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
}
