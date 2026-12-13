import type { Db, Tx } from '@chula-marketplace/db';
import type { ItemStatus, Phase, ReportReason, ReportStatus } from '@chula-marketplace/shared';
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

export interface AdminReportRow {
  id: string;
  itemId: string;
  reason: ReportReason;
  details: string | null;
  countsTowardAutoHide: boolean;
  status: ReportStatus;
  reporterVerified: boolean;
  reporterAccountAgeDays: number;
  resolvedBy: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
}

export interface AdminOpenReportItemRow {
  itemId: string;
  title: string;
  priceThb: number;
  status: ItemStatus;
  phase: Phase;
  sellerId: string;
  sellerName: string | null;
  legalHold: boolean;
  coverImageId: string | null;
  openReportCount: number;
  eligibleReportCount: number;
}

export interface AdminDecidedReportRow {
  id: string;
  itemId: string;
  itemTitle: string;
  reason: ReportReason;
  details: string | null;
  status: 'UPHELD' | 'DISMISSED';
  resolvedBy: string | null;
  resolvedAt: Date | null;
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

  /** Resolves all OPEN reports for an item (UPHELD on remove, DISMISSED on restore/end). */
  async resolveOpenForItem(
    tx: Tx,
    itemId: string,
    status: 'UPHELD' | 'DISMISSED',
    adminId: string | null,
  ): Promise<number> {
    return this.resolveOpenForItems(tx, [itemId], status, adminId);
  }

  /** Resolves all OPEN reports across a batch of items. */
  async resolveOpenForItems(
    tx: Tx,
    itemIds: readonly string[],
    status: 'UPHELD' | 'DISMISSED',
    adminId: string | null,
  ): Promise<number> {
    if (itemIds.length === 0) return 0;
    const rows = await tx
      .updateTable('reports')
      .set({
        status,
        resolved_by: adminId,
        resolved_at: sql`NOW()`,
      })
      .where('item_id', 'in', [...itemIds])
      .where('status', '=', 'OPEN')
      .returning('id')
      .execute();
    return rows.length;
  }

  /**
   * Lists non-ended listings with OPEN reports for the admin queue, sorted auto-hidden (UNDER_REVIEW)
   * first, then by open report count descending. Never returns reporter identity.
   */
  async listOpenReportItems(db: Executor): Promise<AdminOpenReportItemRow[]> {
    const res = await sql<AdminOpenReportItemRow>`
      SELECT i.id AS "itemId",
             i.title,
             i.price_thb AS "priceThb",
             i.status,
             ip.phase,
             i.seller_id AS "sellerId",
             COALESCE(u.custom_name, u.public_name) AS "sellerName",
             i.legal_hold AS "legalHold",
             (SELECT im.id
              FROM item_images im
              WHERE im.item_id = i.id AND im.purge_status = 'NONE'
              ORDER BY im.display_order
              LIMIT 1) AS "coverImageId",
             COUNT(r.id)::int AS "openReportCount",
             COUNT(r.id) FILTER (WHERE r.counts_toward_autohide)::int AS "eligibleReportCount"
      FROM items i
      JOIN item_phases ip ON ip.id = i.id
      JOIN users u ON u.id = i.seller_id
      JOIN reports r ON r.item_id = i.id AND r.status = 'OPEN'
      WHERE i.status IN ('ACTIVE', 'UNDER_REVIEW')
      GROUP BY i.id, ip.phase, u.custom_name, u.public_name
      ORDER BY (i.status = 'UNDER_REVIEW') DESC,
               COUNT(r.id) DESC,
               MIN(r.created_at) ASC
      LIMIT 100
    `.execute(db);
    return res.rows;
  }

  /**
   * Lists reports for given item IDs (optionally OPEN only).
   * Exposes only reporter verification status and account age in days, never reporter_id or email.
   */
  async listForAdminItems(
    db: Executor,
    itemIds: readonly string[],
    openOnly = false,
  ): Promise<AdminReportRow[]> {
    if (itemIds.length === 0) return [];
    const statusFilter = openOnly ? sql`AND r.status = 'OPEN'` : sql``;
    const res = await sql<AdminReportRow>`
      SELECT r.id,
             r.item_id AS "itemId",
             r.reason,
             r.details,
             r.counts_toward_autohide AS "countsTowardAutoHide",
             r.status,
             COALESCE(u.is_chula_verified, FALSE) AS "reporterVerified",
             GREATEST(
               0,
               COALESCE(FLOOR(EXTRACT(EPOCH FROM (r.created_at - u.created_at)) / 86400)::int, 0)
             ) AS "reporterAccountAgeDays",
             r.resolved_by AS "resolvedBy",
             r.resolved_at AS "resolvedAt",
             r.created_at AS "createdAt"
      FROM reports r
      LEFT JOIN users u ON u.id = r.reporter_id
      WHERE r.item_id = ANY(${itemIds}::uuid[])
        ${statusFilter}
      ORDER BY r.created_at ASC
    `.execute(db);
    return res.rows;
  }

  /** Lists reports resolved within the last 90 days. Never returns reporter identity. */
  async listDecidedLast90Days(db: Executor): Promise<AdminDecidedReportRow[]> {
    const res = await sql<AdminDecidedReportRow>`
      SELECT r.id,
             r.item_id AS "itemId",
             i.title AS "itemTitle",
             r.reason,
             r.details,
             r.status,
             r.resolved_by AS "resolvedBy",
             r.resolved_at AS "resolvedAt",
             r.created_at AS "createdAt"
      FROM reports r
      JOIN items i ON i.id = r.item_id
      WHERE r.status IN ('UPHELD', 'DISMISSED')
        AND r.resolved_at >= NOW() - INTERVAL '90 days'
      ORDER BY r.resolved_at DESC
      LIMIT 100
    `.execute(db);
    return res.rows;
  }
}
