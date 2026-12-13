import type { Db, Tx } from '@chula-marketplace/db';
import type { AnnouncementTone } from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

type Executor = Db | Tx;

export interface CurrentAnnouncementRow {
  id: string;
  message: string;
  linkUrl: string | null;
  tone: AnnouncementTone;
  dismissible: boolean;
  endsAt: Date;
}

export interface AdminAnnouncementRow extends CurrentAnnouncementRow {
  startsAt: Date;
  cancelledAt: Date | null;
  createdBy: string;
  createdAt: Date;
  endedBy: string | null;
}

export interface InsertAnnouncementInput {
  message: string;
  linkUrl: string | null;
  tone: AnnouncementTone;
  dismissible: boolean;
  startsAt: Date;
  endsAt: Date;
  createdBy: string;
}

export interface UpdateAnnouncementInput {
  message: string;
  linkUrl: string | null;
  tone: AnnouncementTone;
  dismissible: boolean;
  startsAt: Date;
  endsAt: Date;
}

const ADMIN_COLUMNS = [
  'id',
  'message',
  'link_url as linkUrl',
  'tone',
  'dismissible',
  'starts_at as startsAt',
  'ends_at as endsAt',
  'cancelled_at as cancelledAt',
  'created_by as createdBy',
  'created_at as createdAt',
  'ended_by as endedBy',
] as const;

@Injectable()
export class AnnouncementsRepository {
  async findCurrent(db: Executor): Promise<CurrentAnnouncementRow | null> {
    const row = await db
      .selectFrom('announcements')
      .select([
        'id',
        'message',
        'link_url as linkUrl',
        'tone',
        'dismissible',
        'ends_at as endsAt',
      ])
      .where('cancelled_at', 'is', null)
      .where(sql<boolean>`starts_at <= NOW()`)
      .where(sql<boolean>`ends_at > NOW()`)
      .executeTakeFirst();
    return row ?? null;
  }

  async listAdminByTab(db: Executor, tab: 'current' | 'ended'): Promise<AdminAnnouncementRow[]> {
    if (tab === 'current') {
      return db
        .selectFrom('announcements')
        .select([...ADMIN_COLUMNS])
        .where('cancelled_at', 'is', null)
        .where(sql<boolean>`ends_at > NOW()`)
        .orderBy('starts_at', 'asc')
        .limit(100)
        .execute();
    }
    const res = await sql<AdminAnnouncementRow>`
      SELECT id,
             message,
             link_url AS "linkUrl",
             tone,
             dismissible,
             starts_at AS "startsAt",
             ends_at AS "endsAt",
             cancelled_at AS "cancelledAt",
             created_by AS "createdBy",
             created_at AS "createdAt",
             ended_by AS "endedBy"
      FROM announcements
      WHERE (cancelled_at IS NOT NULL OR ends_at <= NOW())
        AND COALESCE(cancelled_at, ends_at) >= NOW() - INTERVAL '90 days'
      ORDER BY COALESCE(cancelled_at, ends_at) DESC
      LIMIT 100
    `.execute(db);
    return res.rows;
  }

  async findOverlappingId(
    tx: Tx,
    startsAt: Date,
    endsAt: Date,
    excludeId?: string,
  ): Promise<string | null> {
    const excludeClause = excludeId ? sql`AND id <> ${excludeId}` : sql``;
    const res = await sql<{ id: string }>`
      SELECT id
      FROM announcements
      WHERE cancelled_at IS NULL
        AND tstzrange(starts_at, ends_at, '[)') && tstzrange(${startsAt}::timestamptz, ${endsAt}::timestamptz, '[)')
        ${excludeClause}
      LIMIT 1
    `.execute(tx);
    return res.rows[0]?.id ?? null;
  }

  async insert(tx: Tx, input: InsertAnnouncementInput): Promise<AdminAnnouncementRow> {
    return tx
      .insertInto('announcements')
      .values({
        message: input.message,
        link_url: input.linkUrl,
        tone: input.tone,
        dismissible: input.dismissible,
        starts_at: input.startsAt,
        ends_at: input.endsAt,
        created_by: input.createdBy,
      })
      .returning([...ADMIN_COLUMNS])
      .executeTakeFirstOrThrow();
  }

  async findForUpdate(
    tx: Tx,
    id: string,
  ): Promise<{ row: AdminAnnouncementRow; now: Date } | null> {
    const res = await sql<AdminAnnouncementRow & { now: Date }>`
      SELECT id,
             message,
             link_url AS "linkUrl",
             tone,
             dismissible,
             starts_at AS "startsAt",
             ends_at AS "endsAt",
             cancelled_at AS "cancelledAt",
             created_by AS "createdBy",
             created_at AS "createdAt",
             ended_by AS "endedBy",
             NOW() AS now
      FROM announcements
      WHERE id = ${id}
      FOR UPDATE
    `.execute(tx);
    const hit = res.rows[0];
    if (!hit) return null;
    const { now, ...row } = hit;
    return { row, now };
  }

  async update(tx: Tx, id: string, input: UpdateAnnouncementInput): Promise<AdminAnnouncementRow> {
    return tx
      .updateTable('announcements')
      .set({
        message: input.message,
        link_url: input.linkUrl,
        tone: input.tone,
        dismissible: input.dismissible,
        starts_at: input.startsAt,
        ends_at: input.endsAt,
        updated_at: sql`NOW()`,
      })
      .where('id', '=', id)
      .returning([...ADMIN_COLUMNS])
      .executeTakeFirstOrThrow();
  }

  async stopLive(tx: Tx, id: string, adminId: string): Promise<AdminAnnouncementRow> {
    const res = await sql<AdminAnnouncementRow>`
      UPDATE announcements
      SET ends_at = GREATEST(NOW(), starts_at + INTERVAL '1 millisecond'),
          ended_by = ${adminId},
          updated_at = NOW()
      WHERE id = ${id}
      RETURNING id,
                message,
                link_url AS "linkUrl",
                tone,
                dismissible,
                starts_at AS "startsAt",
                ends_at AS "endsAt",
                cancelled_at AS "cancelledAt",
                created_by AS "createdBy",
                created_at AS "createdAt",
                ended_by AS "endedBy"
    `.execute(tx);
    return res.rows[0]!;
  }

  async cancelScheduled(tx: Tx, id: string, adminId: string): Promise<AdminAnnouncementRow> {
    return tx
      .updateTable('announcements')
      .set({
        cancelled_at: sql`NOW()`,
        ended_by: adminId,
        updated_at: sql`NOW()`,
      })
      .where('id', '=', id)
      .returning([...ADMIN_COLUMNS])
      .executeTakeFirstOrThrow();
  }
}
