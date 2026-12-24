import type { Db, Tx } from '@chula-marketplace/db';
import {
  LIMITS,
  type BrowseSort,
  type ContactLinks,
  type EndOutcome,
  type ItemStatus,
  type LegalHoldReason,
  type Phase,
  type RemovalReason,
  type SellerTab,
  type UserStatus,
} from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

type Executor = Db | Tx;

export interface InsertItemInput {
  id: string;
  sellerId: string;
  categoryId: number;
  dormBuildingId: number | null;
  title: string;
  description: string;
  priceThb: number;
  contactLinks: ContactLinks;
}

export interface UpdateItemFieldsInput {
  title?: string;
  description?: string;
  priceThb?: number;
  categoryId?: number;
  dormBuildingId?: number | null;
  contactLinks?: ContactLinks;
}

export interface PublicItemDetailRow {
  id: string;
  title: string;
  description: string;
  priceThb: number;
  categoryId: number;
  dormBuildingId: number | null;
  publishedAt: Date;
  expiresAt: Date;
  sellerVerified: boolean;
  sellerName: string | null;
  sellerAvatarObjectKey: string | null;
}

export interface SellerItemRow extends PublicItemDetailRow {
  status: ItemStatus;
  contactLinks: ContactLinks | null;
  renewCount: number;
  endedAt: Date | null;
  removalReason: RemovalReason | null;
}

export interface OwnedItemLockRow {
  id: string;
  sellerId: string;
  status: ItemStatus;
  expiresAt: Date;
  legalHold: boolean;
}

export interface SearchDocRow {
  id: string;
  title: string;
  description: string;
  priceThb: number;
  categoryId: number;
  dormBuildingId: number | null;
  status: ItemStatus;
  expiresAt: Date;
  publishedAt: Date;
  sellerVerified: boolean;
  tags: string[];
  coverImageId: string | null;
}

export interface BrowseFallbackFilters {
  categoryId?: number;
  dormBuildingId?: number;
  minPrice?: number;
  maxPrice?: number;
  tags?: string[];
  sort: BrowseSort;
  limit: number;
  offset: number;
  includeCategoryCounts?: boolean;
}

export interface BrowseFallbackCardRow {
  id: string;
  title: string;
  priceThb: number;
  categoryId: number;
  dormBuildingId: number | null;
  publishedAt: Date;
  sellerVerified: boolean;
  coverImageId: string | null;
}

export interface ItemEmailContextRow {
  itemId: string;
  title: string;
  priceThb: number;
  itemStatus: ItemStatus;
  expiresAt: Date;
  /** Set exactly when an admin removed the listing. */
  removalReason: RemovalReason | null;
  sellerEmail: string | null;
  /** The seller's nickname, else their Google name: for the email greeting. */
  sellerName: string | null;
  sellerStatus: UserStatus;
  sellerId: string;
  /** The seller's email preferences, read at send time like the address. */
  sellerEmailExpiryReminders: boolean;
  sellerEmailModerationNotices: boolean;
}

export interface LiveItemContactRow {
  sellerId: string;
  contactLinks: ContactLinks | null;
}

export interface ItemExportRow {
  id: string;
  title: string;
  description: string;
  priceThb: number;
  categoryId: number;
  dormBuildingId: number | null;
  status: ItemStatus;
  removalReason: RemovalReason | null;
  contactLinks: ContactLinks | null;
  publishedAt: Date;
  expiresAt: Date;
  endedAt: Date | null;
  createdAt: Date;
}

export interface AdminItemSummaryRow {
  id: string;
  title: string;
  priceThb: number;
  categoryId: number;
  dormBuildingId: number | null;
  status: ItemStatus;
  phase: Phase;
  sellerId: string;
  sellerName: string | null;
  legalHold: boolean;
  legalHoldReason: LegalHoldReason | null;
  legalHoldSince: Date | null;
  removalReason: RemovalReason | null;
  openReportCount: number;
  publishedAt: Date;
  expiresAt: Date;
  endedAt: Date | null;
  createdAt: Date;
  coverImageId: string | null;
}

export interface AdminItemDetailRow extends AdminItemSummaryRow {
  description: string;
  renewCount: number;
  contactLinks: ContactLinks | null;
}

export interface AdminItemsFilter {
  q?: string;
  phase?: Phase;
  held?: boolean;
  sellerId?: string;
}

@Injectable()
export class ItemsRepository {
  /** Counts listings that currently occupy a seller's active quota slot (ACTIVE and not expired). */
  async countLiveBySeller(db: Executor, sellerId: string): Promise<number> {
    const row = await db
      .selectFrom('items')
      .select(sql<number>`COUNT(*)::int`.as('count'))
      .where('seller_id', '=', sellerId)
      .where('status', '=', 'ACTIVE')
      .where(sql<boolean>`expires_at > NOW()`)
      .executeTakeFirstOrThrow();
    return row.count;
  }

  async insert(tx: Tx, input: InsertItemInput): Promise<void> {
    await tx
      .insertInto('items')
      .values({
        id: input.id,
        seller_id: input.sellerId,
        category_id: input.categoryId,
        dorm_building_id: input.dormBuildingId,
        title: input.title,
        description: input.description,
        price_thb: input.priceThb,
        contact_links: input.contactLinks,
        expires_at: sql<Date>`NOW() + make_interval(days => ${LIMITS.listingDays})`,
      })
      .execute();
  }

  /**
   * Public listing detail: strictly enforces live visibility (status = 'ACTIVE' AND expires_at > NOW())
   * and never selects contact links, email, full Google display_name, or Google avatar_url.
   */
  async findLiveDetailById(db: Executor, itemId: string): Promise<PublicItemDetailRow | null> {
    const result = await sql<PublicItemDetailRow>`
      SELECT i.id,
             i.title,
             i.description,
             i.price_thb AS "priceThb",
             i.category_id AS "categoryId",
             i.dorm_building_id AS "dormBuildingId",
             i.published_at AS "publishedAt",
             i.expires_at AS "expiresAt",
             u.is_chula_verified AS "sellerVerified",
             COALESCE(u.custom_name, u.public_name) AS "sellerName",
             ua.object_key AS "sellerAvatarObjectKey"
      FROM items i
      JOIN users u ON u.id = i.seller_id
      LEFT JOIN user_avatars ua ON ua.user_id = u.id AND ua.purge_status = 'NONE'
      WHERE i.id = ${itemId}
        AND i.status = 'ACTIVE'
        AND i.expires_at > NOW()
    `.execute(db);
    return result.rows[0] ?? null;
  }

  async findOwnedById(db: Executor, itemId: string, sellerId: string): Promise<SellerItemRow | null> {
    const result = await sql<SellerItemRow>`
      SELECT i.id,
             i.title,
             i.description,
             i.price_thb AS "priceThb",
             i.category_id AS "categoryId",
             i.dorm_building_id AS "dormBuildingId",
             i.published_at AS "publishedAt",
             i.expires_at AS "expiresAt",
             i.status,
             i.contact_links AS "contactLinks",
             i.renew_count AS "renewCount",
             i.ended_at AS "endedAt",
             i.removal_reason AS "removalReason",
             u.is_chula_verified AS "sellerVerified",
             COALESCE(u.custom_name, u.public_name) AS "sellerName",
             ua.object_key AS "sellerAvatarObjectKey"
      FROM items i
      JOIN users u ON u.id = i.seller_id
      LEFT JOIN user_avatars ua ON ua.user_id = u.id AND ua.purge_status = 'NONE'
      WHERE i.id = ${itemId}
        AND i.seller_id = ${sellerId}
    `.execute(db);
    return result.rows[0] ?? null;
  }

  async listBySellerAndTab(db: Executor, sellerId: string, tab: SellerTab): Promise<SellerItemRow[]> {
    const phases =
      tab === 'live'
        ? ['LIVE', 'UNDER_REVIEW']
        : tab === 'expired'
          ? ['GRACE', 'DUE_FOR_PURGE']
          : ['ENDED'];

    const result = await sql<SellerItemRow>`
      SELECT i.id,
             i.title,
             i.description,
             i.price_thb AS "priceThb",
             i.category_id AS "categoryId",
             i.dorm_building_id AS "dormBuildingId",
             i.published_at AS "publishedAt",
             i.expires_at AS "expiresAt",
             i.status,
             i.contact_links AS "contactLinks",
             i.renew_count AS "renewCount",
             i.ended_at AS "endedAt",
             i.removal_reason AS "removalReason",
             u.is_chula_verified AS "sellerVerified",
             COALESCE(u.custom_name, u.public_name) AS "sellerName",
             ua.object_key AS "sellerAvatarObjectKey"
      FROM items i
      JOIN item_phases ip ON ip.id = i.id
      JOIN users u ON u.id = i.seller_id
      LEFT JOIN user_avatars ua ON ua.user_id = u.id AND ua.purge_status = 'NONE'
      WHERE i.seller_id = ${sellerId}
        AND ip.phase = ANY(${phases}::text[])
      ORDER BY i.created_at DESC
    `.execute(db);
    return result.rows;
  }

  async findOwnedForUpdate(
    tx: Tx,
    itemId: string,
    sellerId: string,
  ): Promise<OwnedItemLockRow | null> {
    const row = await tx
      .selectFrom('items')
      .select([
        'id',
        'seller_id as sellerId',
        'status',
        'expires_at as expiresAt',
        'legal_hold as legalHold',
      ])
      .where('id', '=', itemId)
      .where('seller_id', '=', sellerId)
      .forUpdate()
      .executeTakeFirst();
    return row ?? null;
  }

  /**
   * Updates mutable fields on a live listing and always bumps updated_at = NOW()
   * (including image-only or tag-only edits where `fields` is empty).
   * Never alters expires_at or published_at.
   */
  async updateFields(tx: Tx, itemId: string, fields: UpdateItemFieldsInput): Promise<void> {
    const patch: Record<string, unknown> = { updated_at: sql`NOW()` };
    if (fields.title !== undefined) patch['title'] = fields.title;
    if (fields.description !== undefined) patch['description'] = fields.description;
    if (fields.priceThb !== undefined) patch['price_thb'] = fields.priceThb;
    if (fields.categoryId !== undefined) patch['category_id'] = fields.categoryId;
    if (fields.dormBuildingId !== undefined) patch['dorm_building_id'] = fields.dormBuildingId;
    if (fields.contactLinks !== undefined) patch['contact_links'] = fields.contactLinks;

    await tx.updateTable('items').set(patch).where('id', '=', itemId).execute();
  }

  async renew(tx: Tx, itemId: string): Promise<Date> {
    const row = await tx
      .updateTable('items')
      .set({
        expires_at: sql<Date>`NOW() + make_interval(days => ${LIMITS.listingDays})`,
        published_at: sql<Date>`NOW()`,
        last_renewed_at: sql<Date>`NOW()`,
        renew_count: sql<number>`renew_count + 1`,
        reminder_sent_at: null,
        updated_at: sql<Date>`NOW()`,
      })
      .where('id', '=', itemId)
      .returning('expires_at as expiresAt')
      .executeTakeFirstOrThrow();
    return row.expiresAt;
  }

  async end(tx: Tx, itemId: string, outcome: EndOutcome): Promise<void> {
    await sql`
      UPDATE items
      SET status = ${outcome},
          ended_at = NOW(),
          updated_at = NOW(),
          contact_links = CASE WHEN legal_hold THEN contact_links ELSE NULL END
      WHERE id = ${itemId}
    `.execute(tx);
  }

  /**
   * Conditional claim-before-purge for items past the 72-hour grace window.
   * Any renewal that commits first no longer matches expires_at <= NOW() - 72 hours and is skipped.
   */
  async claimDueForPurge(tx: Tx, limit = 100): Promise<string[]> {
    const result = await sql<{ id: string }>`
      WITH due AS (
        SELECT id
        FROM items
        WHERE status IN ('ACTIVE', 'UNDER_REVIEW')
          AND expires_at <= NOW() - make_interval(hours => ${LIMITS.graceHours})
          AND legal_hold = FALSE
        ORDER BY expires_at
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE items i
      SET status = 'PURGED',
          contact_links = NULL,
          ended_at = NOW(),
          updated_at = NOW()
      FROM due
      WHERE i.id = due.id
      RETURNING i.id
    `.execute(tx);
    return result.rows.map((r) => r.id);
  }

  /** Reads the authoritative current listing state for Meilisearch synchronization. */
  async findForSearchDoc(db: Executor, itemId: string): Promise<SearchDocRow | null> {
    const result = await sql<SearchDocRow>`
      SELECT i.id,
             i.title,
             i.description,
             i.price_thb AS "priceThb",
             i.category_id AS "categoryId",
             i.dorm_building_id AS "dormBuildingId",
             i.status,
             i.expires_at AS "expiresAt",
             i.published_at AS "publishedAt",
             u.is_chula_verified AS "sellerVerified",
             COALESCE(ARRAY_AGG(t.name ORDER BY t.name) FILTER (WHERE t.id IS NOT NULL), '{}') AS tags,
             (SELECT im.id
              FROM item_images im
              WHERE im.item_id = i.id AND im.purge_status = 'NONE'
              ORDER BY im.display_order
              LIMIT 1) AS "coverImageId"
      FROM items i
      JOIN users u ON u.id = i.seller_id
      LEFT JOIN item_tags it ON it.item_id = i.id
      LEFT JOIN tags t ON t.id = it.tag_id
      WHERE i.id = ${itemId}
      GROUP BY i.id, u.is_chula_verified
    `.execute(db);
    return result.rows[0] ?? null;
  }

  /**
   * Public browse fallback used when Meilisearch is unavailable and no search query `q` is set.
   * Enforces live visibility and never returns seller names or contact links.
   */
  async browseFallback(
    db: Executor,
    filters: BrowseFallbackFilters,
  ): Promise<{
    rows: BrowseFallbackCardRow[];
    total: number;
    categoryCounts?: Record<string, number>;
  }> {
    const cat = filters.categoryId ?? null;
    const dorm = filters.dormBuildingId ?? null;
    const minPrice = filters.minPrice ?? null;
    const maxPrice = filters.maxPrice ?? null;
    const tags = filters.tags && filters.tags.length > 0 ? filters.tags : null;

    const orderBy =
      filters.sort === 'price_asc'
        ? sql`i.price_thb ASC, i.published_at DESC`
        : filters.sort === 'price_desc'
          ? sql`i.price_thb DESC, i.published_at DESC`
          : sql`i.published_at DESC`;

    const baseWhere = sql`
      i.status = 'ACTIVE'
      AND i.expires_at > NOW()
      AND (${dorm}::smallint IS NULL OR i.dorm_building_id = ${dorm})
      AND (${minPrice}::int IS NULL OR i.price_thb >= ${minPrice})
      AND (${maxPrice}::int IS NULL OR i.price_thb <= ${maxPrice})
      AND (${tags}::text[] IS NULL OR EXISTS (
        SELECT 1
        FROM item_tags it
        JOIN tags t ON t.id = it.tag_id
        WHERE it.item_id = i.id AND t.name = ANY(${tags}::text[])
      ))
    `;
    const where = sql`
      ${baseWhere}
      AND (${cat}::smallint IS NULL OR i.category_id = ${cat})
    `;

    const [countRes, rowsRes, facetRows] = await Promise.all([
      sql<{ total: number }>`SELECT COUNT(*)::int AS total FROM items i WHERE ${where}`.execute(db),
      sql<BrowseFallbackCardRow>`
        SELECT i.id,
               i.title,
               i.price_thb AS "priceThb",
               i.category_id AS "categoryId",
               i.dorm_building_id AS "dormBuildingId",
               i.published_at AS "publishedAt",
               u.is_chula_verified AS "sellerVerified",
               (SELECT im.id
                FROM item_images im
                WHERE im.item_id = i.id AND im.purge_status = 'NONE'
                ORDER BY im.display_order
                LIMIT 1) AS "coverImageId"
        FROM items i
        JOIN users u ON u.id = i.seller_id
        WHERE ${where}
        ORDER BY ${orderBy}
        LIMIT ${filters.limit} OFFSET ${filters.offset}
      `.execute(db),
      filters.includeCategoryCounts
        ? sql<{ categoryId: number; count: number }>`
            SELECT i.category_id AS "categoryId", COUNT(*)::int AS count
            FROM items i
            WHERE ${baseWhere}
            GROUP BY i.category_id
          `.execute(db)
        : Promise.resolve(null),
    ]);

    let categoryCounts: Record<string, number> | undefined;
    if (facetRows) {
      categoryCounts = {};
      for (const row of facetRows.rows) {
        categoryCounts[String(row.categoryId)] = Number(row.count);
      }
    }

    return {
      rows: rowsRes.rows,
      total: countRes.rows[0]?.total ?? 0,
      ...(categoryCounts ? { categoryCounts } : {}),
    };
  }

  /** Reads current seller email and listing state at outbox dispatch time. */
  async findEmailContext(db: Executor, itemId: string): Promise<ItemEmailContextRow | null> {
    const result = await sql<ItemEmailContextRow>`
      SELECT i.id AS "itemId",
             i.title,
             i.price_thb AS "priceThb",
             i.status AS "itemStatus",
             i.expires_at AS "expiresAt",
             i.removal_reason AS "removalReason",
             COALESCE(ne.email, u.email) AS "sellerEmail",
             COALESCE(u.custom_name, u.public_name) AS "sellerName",
             u.status AS "sellerStatus",
             u.id AS "sellerId",
             u.email_expiry_reminders AS "sellerEmailExpiryReminders",
             u.email_moderation_notices AS "sellerEmailModerationNotices"
      FROM items i
      JOIN users u ON u.id = i.seller_id
      LEFT JOIN notification_emails ne ON ne.user_id = u.id
      WHERE i.id = ${itemId}
    `.execute(db);
    return result.rows[0] ?? null;
  }

  /** Selects seller_id and contact_links only while the listing is LIVE (ACTIVE and unexpired). */
  async findLiveContactById(db: Executor, itemId: string): Promise<LiveItemContactRow | null> {
    const row = await db
      .selectFrom('items')
      .select(['seller_id as sellerId', 'contact_links as contactLinks'])
      .where('id', '=', itemId)
      .where('status', '=', 'ACTIVE')
      .where(sql<boolean>`expires_at > NOW()`)
      .executeTakeFirst();
    return row ?? null;
  }

  /** Locks any item row FOR UPDATE regardless of owner (used by report submission and moderation). */
  async findForUpdate(tx: Tx, itemId: string): Promise<OwnedItemLockRow | null> {
    const row = await tx
      .selectFrom('items')
      .select([
        'id',
        'seller_id as sellerId',
        'status',
        'expires_at as expiresAt',
        'legal_hold as legalHold',
      ])
      .where('id', '=', itemId)
      .forUpdate()
      .executeTakeFirst();
    return row ?? null;
  }

  async markUnderReview(tx: Tx, itemId: string): Promise<void> {
    await tx
      .updateTable('items')
      .set({ status: 'UNDER_REVIEW', updated_at: sql`NOW()` })
      .where('id', '=', itemId)
      .execute();
  }

  async listIdsBySeller(db: Executor, sellerId: string): Promise<string[]> {
    const rows = await db
      .selectFrom('items')
      .select('id')
      .where('seller_id', '=', sellerId)
      .execute();
    return rows.map((r) => r.id);
  }

  async listLiveIdsBySeller(db: Executor, sellerId: string): Promise<string[]> {
    const rows = await db
      .selectFrom('items')
      .select('id')
      .where('seller_id', '=', sellerId)
      .where('status', '=', 'ACTIVE')
      .where(sql<boolean>`expires_at > NOW()`)
      .orderBy('created_at', 'desc')
      .execute();
    return rows.map((r) => r.id);
  }

  /**
   * Locks live listings owned by `sellerId` in deterministic `id` order, bumps `updated_at`
   * so search sync treats them as newer, and returns their IDs for `SEARCH_SYNC`.
   */
  async touchLiveBySeller(tx: Tx, sellerId: string): Promise<string[]> {
    const locked = await tx
      .selectFrom('items')
      .select('id')
      .where('seller_id', '=', sellerId)
      .where('status', '=', 'ACTIVE')
      .where(sql<boolean>`expires_at > NOW()`)
      .orderBy('id', 'asc')
      .forUpdate()
      .execute();
    const ids = locked.map((r) => r.id);
    if (ids.length === 0) return [];

    await tx
      .updateTable('items')
      .set({ updated_at: sql`NOW()` })
      .where('id', 'in', ids)
      .execute();

    return ids;
  }

  async listAllBySellerForExport(db: Executor, sellerId: string): Promise<ItemExportRow[]> {
    return db
      .selectFrom('items')
      .select([
        'id',
        'title',
        'description',
        'price_thb as priceThb',
        'category_id as categoryId',
        'dorm_building_id as dormBuildingId',
        'status',
        'removal_reason as removalReason',
        'contact_links as contactLinks',
        'published_at as publishedAt',
        'expires_at as expiresAt',
        'ended_at as endedAt',
        'created_at as createdAt',
      ])
      .where('seller_id', '=', sellerId)
      .orderBy('created_at', 'desc')
      .execute();
  }

  /**
   * Ends all ACTIVE / UNDER_REVIEW items belonging to a seller during account erasure,
   * preserving contact_links only on items under legal hold.
   */
  async removeActiveForSellerErasure(tx: Tx, sellerId: string): Promise<string[]> {
    const result = await sql<{ id: string }>`
      UPDATE items
      SET status = 'REMOVED',
          ended_at = NOW(),
          updated_at = NOW(),
          contact_links = CASE WHEN legal_hold THEN contact_links ELSE NULL END
      WHERE seller_id = ${sellerId}
        AND status IN ('ACTIVE', 'UNDER_REVIEW')
      RETURNING id
    `.execute(tx);
    return result.rows.map((r) => r.id);
  }

  async findTitleById(db: Executor, itemId: string): Promise<string | null> {
    const row = await db
      .selectFrom('items')
      .select('title')
      .where('id', '=', itemId)
      .executeTakeFirst();
    return row?.title ?? null;
  }

  async listForAdmin(db: Executor, filter: AdminItemsFilter): Promise<AdminItemSummaryRow[]> {
    const phaseClause = filter.phase ? sql`AND ip.phase = ${filter.phase}` : sql``;
    const heldClause = filter.held !== undefined ? sql`AND i.legal_hold = ${filter.held}` : sql``;
    const sellerClause = filter.sellerId ? sql`AND i.seller_id = ${filter.sellerId}` : sql``;

    let queryClause = sql``;
    if (filter.q && filter.q.length > 0) {
      if (UUID_RE.test(filter.q)) {
        queryClause = sql`AND i.id = ${filter.q}::uuid`;
      } else {
        const pattern = `%${escapeLike(filter.q)}%`;
        queryClause = sql`AND i.title ILIKE ${pattern} ESCAPE '\\'`;
      }
    }

    const res = await sql<AdminItemSummaryRow>`
      SELECT i.id,
             i.title,
             i.price_thb AS "priceThb",
             i.category_id AS "categoryId",
             i.dorm_building_id AS "dormBuildingId",
             i.status,
             ip.phase,
             i.seller_id AS "sellerId",
             COALESCE(u.custom_name, u.public_name) AS "sellerName",
             i.legal_hold AS "legalHold",
             i.legal_hold_reason AS "legalHoldReason",
             i.legal_hold_since AS "legalHoldSince",
             i.removal_reason AS "removalReason",
             (SELECT COUNT(*)::int FROM reports r WHERE r.item_id = i.id AND r.status = 'OPEN') AS "openReportCount",
             i.published_at AS "publishedAt",
             i.expires_at AS "expiresAt",
             i.ended_at AS "endedAt",
             i.created_at AS "createdAt",
             (SELECT im.id
              FROM item_images im
              WHERE im.item_id = i.id AND im.purge_status = 'NONE'
              ORDER BY im.display_order
              LIMIT 1) AS "coverImageId"
      FROM items i
      JOIN item_phases ip ON ip.id = i.id
      JOIN users u ON u.id = i.seller_id
      WHERE TRUE
        ${phaseClause}
        ${heldClause}
        ${sellerClause}
        ${queryClause}
      ORDER BY i.created_at DESC
      LIMIT 100
    `.execute(db);
    return res.rows;
  }

  async findAdminDetailById(db: Executor, itemId: string): Promise<AdminItemDetailRow | null> {
    const res = await sql<AdminItemDetailRow>`
      SELECT i.id,
             i.title,
             i.description,
             i.price_thb AS "priceThb",
             i.category_id AS "categoryId",
             i.dorm_building_id AS "dormBuildingId",
             i.status,
             ip.phase,
             i.seller_id AS "sellerId",
             COALESCE(u.custom_name, u.public_name) AS "sellerName",
             i.legal_hold AS "legalHold",
             i.legal_hold_reason AS "legalHoldReason",
             i.legal_hold_since AS "legalHoldSince",
             i.removal_reason AS "removalReason",
             i.renew_count AS "renewCount",
             i.contact_links AS "contactLinks",
             (SELECT COUNT(*)::int FROM reports r WHERE r.item_id = i.id AND r.status = 'OPEN') AS "openReportCount",
             i.published_at AS "publishedAt",
             i.expires_at AS "expiresAt",
             i.ended_at AS "endedAt",
             i.created_at AS "createdAt",
             (SELECT im.id
              FROM item_images im
              WHERE im.item_id = i.id AND im.purge_status = 'NONE'
              ORDER BY im.display_order
              LIMIT 1) AS "coverImageId"
      FROM items i
      JOIN item_phases ip ON ip.id = i.id
      JOIN users u ON u.id = i.seller_id
      WHERE i.id = ${itemId}
    `.execute(db);
    return res.rows[0] ?? null;
  }

  async restoreFromUnderReview(tx: Tx, itemId: string): Promise<void> {
    await tx
      .updateTable('items')
      .set({ status: 'ACTIVE', updated_at: sql`NOW()` })
      .where('id', '=', itemId)
      .execute();
  }

  async removeByAdmin(tx: Tx, itemId: string, reason: RemovalReason): Promise<void> {
    await sql`
      UPDATE items
      SET status = 'REMOVED_BY_ADMIN',
          removal_reason = ${reason},
          ended_at = NOW(),
          updated_at = NOW(),
          contact_links = CASE WHEN legal_hold THEN contact_links ELSE NULL END
      WHERE id = ${itemId}
    `.execute(tx);
  }

  async setLegalHold(tx: Tx, itemId: string, reason: LegalHoldReason): Promise<void> {
    await tx
      .updateTable('items')
      .set({
        legal_hold: true,
        legal_hold_reason: reason,
        legal_hold_since: sql`NOW()`,
        updated_at: sql`NOW()`,
      })
      .where('id', '=', itemId)
      .execute();
  }

  /**
   * Releases a legal hold on a listing; if the listing is already ended, clears contact_links
   * in the same statement so items_ended_have_no_contacts stays satisfied.
   */
  async releaseLegalHold(tx: Tx, itemId: string): Promise<void> {
    await sql`
      UPDATE items
      SET legal_hold = FALSE,
          legal_hold_reason = NULL,
          legal_hold_since = NULL,
          updated_at = NOW(),
          contact_links = CASE
            WHEN status NOT IN ('ACTIVE', 'UNDER_REVIEW') THEN NULL
            ELSE contact_links
          END
      WHERE id = ${itemId}
    `.execute(tx);
  }

  /** Places BAN_REVIEW legal holds on every unheld listing still in the database for a banned user. */
  async holdAllForBannedSeller(tx: Tx, sellerId: string): Promise<string[]> {
    const res = await sql<{ id: string }>`
      UPDATE items
      SET legal_hold = TRUE,
          legal_hold_reason = 'BAN_REVIEW',
          legal_hold_since = NOW(),
          updated_at = NOW()
      WHERE seller_id = ${sellerId}
        AND NOT legal_hold
      RETURNING id
    `.execute(tx);
    return res.rows.map((r) => r.id);
  }

  /** Removes all live/under-review listings belonging to a banned seller with SELLER_BANNED reason. */
  async removeActiveForBannedSeller(
    tx: Tx,
    sellerId: string,
  ): Promise<Array<{ id: string; legalHold: boolean }>> {
    const res = await sql<{ id: string; legalHold: boolean }>`
      UPDATE items
      SET status = 'REMOVED_BY_ADMIN',
          removal_reason = 'SELLER_BANNED',
          ended_at = NOW(),
          updated_at = NOW(),
          contact_links = CASE WHEN legal_hold THEN contact_links ELSE NULL END
      WHERE seller_id = ${sellerId}
        AND status IN ('ACTIVE', 'UNDER_REVIEW')
      RETURNING id, legal_hold AS "legalHold"
    `.execute(tx);
    return res.rows;
  }

  /** IDs of every listing whose row changed at or after `since`, whatever its status. */
  async listIdsUpdatedSince(db: Executor, since: Date): Promise<string[]> {
    const rows = await db
      .selectFrom('items')
      .select('id')
      .where('updated_at', '>=', since)
      .orderBy('id', 'asc')
      .execute();
    return rows.map((r) => r.id);
  }

  /** Reads a batch of live listings using keyset pagination for full Meilisearch reindex. */
  async listLiveSearchDocsBatch(
    db: Executor,
    limit: number,
    afterId?: string,
  ): Promise<SearchDocRow[]> {
    const afterClause = afterId ? sql`AND i.id > ${afterId}::uuid` : sql``;
    const result = await sql<SearchDocRow>`
      SELECT i.id,
             i.title,
             i.description,
             i.price_thb AS "priceThb",
             i.category_id AS "categoryId",
             i.dorm_building_id AS "dormBuildingId",
             i.status,
             i.expires_at AS "expiresAt",
             i.published_at AS "publishedAt",
             u.is_chula_verified AS "sellerVerified",
             COALESCE(ARRAY_AGG(t.name ORDER BY t.name) FILTER (WHERE t.id IS NOT NULL), '{}') AS tags,
             (SELECT im.id
              FROM item_images im
              WHERE im.item_id = i.id AND im.purge_status = 'NONE'
              ORDER BY im.display_order
              LIMIT 1) AS "coverImageId"
      FROM items i
      JOIN users u ON u.id = i.seller_id
      LEFT JOIN item_tags it ON it.item_id = i.id
      LEFT JOIN tags t ON t.id = it.tag_id
      WHERE i.status = 'ACTIVE'
        AND i.expires_at > NOW()
        ${afterClause}
      GROUP BY i.id, u.is_chula_verified
      ORDER BY i.id ASC
      LIMIT ${limit}
    `.execute(db);
    return result.rows;
  }
}
