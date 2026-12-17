import type { Db, Tx } from '@chula-marketplace/db';
import type { Lookup } from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

type Executor = Db | Tx;

/**
 * Upper bound on the rows each search-suggestion query reads. Live listings are few (each seller
 * has at most a handful), so this is only a guard against a bug loading every listing ever made.
 */
export const SUGGESTION_SOURCE_MAX_ROWS = 20_000;

@Injectable()
export class MetaRepository {
  async listActiveCategories(db: Executor): Promise<Lookup[]> {
    const rows = await db
      .selectFrom('categories')
      .select([
        'id',
        'slug',
        'name_th as nameTh',
        'short_name_th as shortNameTh',
        'name_en as nameEn',
      ])
      .where('is_active', '=', true)
      .orderBy('sort_order', 'asc')
      .orderBy('id', 'asc')
      .execute();
    return rows;
  }

  async listActiveDormBuildings(db: Executor): Promise<Lookup[]> {
    const rows = await db
      .selectFrom('dorm_buildings')
      .select([
        'id',
        'slug',
        'name_th as nameTh',
        'short_name_th as shortNameTh',
        'name_en as nameEn',
      ])
      .where('is_active', '=', true)
      .orderBy('sort_order', 'asc')
      .orderBy('id', 'asc')
      .execute();
    return rows;
  }

  async listPredefinedTags(db: Executor): Promise<string[]> {
    const rows = await db
      .selectFrom('tags')
      .select('name')
      .where('is_predefined', '=', true)
      .orderBy('name', 'asc')
      .execute();
    return rows.map((r) => r.name);
  }

  /** Counts currently live (ACTIVE & unexpired) listings grouped by category ID. */
  async countLiveItemsByCategory(
    db: Executor,
  ): Promise<Array<{ categoryId: number; count: number }>> {
    const rows = await db
      .selectFrom('items')
      .select(['category_id as categoryId', sql<number>`COUNT(*)::int`.as('count')])
      .where('status', '=', 'ACTIVE')
      .where(sql<boolean>`expires_at > NOW()`)
      .groupBy('category_id')
      .execute();
    return rows.map((row) => ({ categoryId: row.categoryId, count: Number(row.count) }));
  }

  /** (seller, title) of every live (ACTIVE & unexpired) listing, for search suggestions. */
  async listLiveTitles(db: Executor): Promise<Array<{ sellerId: string; title: string }>> {
    return db
      .selectFrom('items')
      .select(['seller_id as sellerId', 'title'])
      .where('status', '=', 'ACTIVE')
      .where(sql<boolean>`expires_at > NOW()`)
      .limit(SUGGESTION_SOURCE_MAX_ROWS)
      .execute();
  }

  /** Distinct (seller, tag name) pairs over live (ACTIVE & unexpired) listings, for search suggestions. */
  async listLiveTagNames(db: Executor): Promise<Array<{ sellerId: string; name: string }>> {
    return db
      .selectFrom('items as i')
      .innerJoin('item_tags as it', 'it.item_id', 'i.id')
      .innerJoin('tags as t', 't.id', 'it.tag_id')
      .select(['i.seller_id as sellerId', 't.name as name'])
      .distinct()
      .where('i.status', '=', 'ACTIVE')
      .where(sql<boolean>`i.expires_at > NOW()`)
      .limit(SUGGESTION_SOURCE_MAX_ROWS)
      .execute();
  }

  async isActiveCategory(db: Executor, id: number): Promise<boolean> {
    const row = await db
      .selectFrom('categories')
      .select('id')
      .where('id', '=', id)
      .where('is_active', '=', true)
      .executeTakeFirst();
    return row !== undefined;
  }

  async isActiveDormBuilding(db: Executor, id: number): Promise<boolean> {
    const row = await db
      .selectFrom('dorm_buildings')
      .select('id')
      .where('id', '=', id)
      .where('is_active', '=', true)
      .executeTakeFirst();
    return row !== undefined;
  }

  async findCategoryIdBySlug(db: Executor, slug: string): Promise<number | null> {
    const row = await db
      .selectFrom('categories')
      .select('id')
      .where('slug', '=', slug)
      .where('is_active', '=', true)
      .executeTakeFirst();
    return row?.id ?? null;
  }

  async findDormIdBySlug(db: Executor, slug: string): Promise<number | null> {
    const row = await db
      .selectFrom('dorm_buildings')
      .select('id')
      .where('slug', '=', slug)
      .where('is_active', '=', true)
      .executeTakeFirst();
    return row?.id ?? null;
  }
}
