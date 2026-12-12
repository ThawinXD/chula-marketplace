import type { Db, Tx } from '@chula-marketplace/db';
import type { ReportReason } from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

type Executor = Db | Tx;

export interface InsertReportInput {
  itemId: string;
  reporterId: string;
  reason: ReportReason;
  details: string | null;
  countsTowardAutoHide: boolean;
}

export interface FiledReportExportRow {
  itemId: string;
  reason: ReportReason;
  details: string | null;
  createdAt: Date;
}

@Injectable()
export class ReportsRepository {
  /**
   * Inserts a report unless this user already reported the listing.
   * Returns the new report ID, or null on duplicate (item_id, reporter_id).
   */
  async insertIfNew(tx: Tx, input: InsertReportInput): Promise<string | null> {
    const row = await tx
      .insertInto('reports')
      .values({
        item_id: input.itemId,
        reporter_id: input.reporterId,
        reason: input.reason,
        details: input.details,
        counts_toward_autohide: input.countsTowardAutoHide,
      })
      .onConflict((oc) => oc.columns(['item_id', 'reporter_id']).doNothing())
      .returning('id')
      .executeTakeFirst();
    return row?.id ?? null;
  }

  async countOpenEligible(tx: Tx, itemId: string): Promise<number> {
    const row = await tx
      .selectFrom('reports')
      .select(sql<number>`COUNT(*)::int`.as('count'))
      .where('item_id', '=', itemId)
      .where('status', '=', 'OPEN')
      .where('counts_toward_autohide', '=', true)
      .executeTakeFirstOrThrow();
    return row.count;
  }

  async listFiledByUserForExport(db: Executor, userId: string): Promise<FiledReportExportRow[]> {
    return db
      .selectFrom('reports')
      .select([
        'item_id as itemId',
        'reason',
        'details',
        'created_at as createdAt',
      ])
      .where('reporter_id', '=', userId)
      .orderBy('created_at', 'desc')
      .execute();
  }
}
