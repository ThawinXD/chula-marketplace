import type { Db, Tx } from '@chula-marketplace/db';
import type { Lookup } from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';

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
}
