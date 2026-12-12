import type { Db, JsonValue, Tx } from '@chula-marketplace/db';
import { Injectable } from '@nestjs/common';

type Executor = Db | Tx;

export interface SearchPerformedMetadata {
  q: string | null;
  filters: Record<string, JsonValue>;
  resultCount: number;
  source: 'search' | 'database';
}

@Injectable()
export class AnalyticsRepository {
  /** Writes an anonymous search analytics row (never includes a user ID or IP address). */
  async insertSearchPerformed(db: Executor, metadata: SearchPerformedMetadata): Promise<void> {
    await db
      .insertInto('analytics_events')
      .values({
        event_type: 'SEARCH_PERFORMED',
        metadata: {
          q: metadata.q,
          filters: metadata.filters,
          resultCount: metadata.resultCount,
          source: metadata.source,
        },
      })
      .execute();
  }
}
