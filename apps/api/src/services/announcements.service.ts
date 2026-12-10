import type { Db } from '@chula-marketplace/db';
import type { Announcement } from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DB } from '../common/tokens.ts';
import { AnnouncementsRepository } from '../data/repositories/announcements.repository.ts';

@Injectable()
export class AnnouncementsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly announcementsRepo: AnnouncementsRepository,
  ) {}

  async getCurrent(): Promise<Announcement | null> {
    const row = await this.announcementsRepo.findCurrent(this.db);
    if (!row) return null;
    return {
      id: row.id,
      message: row.message,
      linkUrl: row.linkUrl,
      tone: row.tone,
      dismissible: row.dismissible,
      endsAt: row.endsAt.toISOString(),
    };
  }
}
