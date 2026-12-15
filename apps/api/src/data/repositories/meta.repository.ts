import type { Db, Tx } from '@chula-marketplace/db';
import type { Lookup } from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

type Executor = Db | Tx;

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
