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
}
