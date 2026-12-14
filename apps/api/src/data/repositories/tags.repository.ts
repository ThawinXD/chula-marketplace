import type { Db, Tx } from '@chula-marketplace/db';
import { Injectable } from '@nestjs/common';

type Executor = Db | Tx;

@Injectable()
export class TagsRepository {
  /**
   * Replaces all tags linked to an item, creating any missing normalized tag rows idempotently.
   * The item_tags delete must stay first: its lock is what the nightly unused-tag cleanup waits for
   * (MaintenanceRepository.deleteUnusedTags), so no tag this transaction uses can be deleted under it.
   */
  async replaceForItem(tx: Tx, itemId: string, normalizedTags: readonly string[]): Promise<void> {
    await tx.deleteFrom('item_tags').where('item_id', '=', itemId).execute();
    if (normalizedTags.length === 0) return;

    await tx
      .insertInto('tags')
      .values(normalizedTags.map((name) => ({ name })))
      .onConflict((oc) => oc.column('name').doNothing())
      .execute();

    const tagRows = await tx
      .selectFrom('tags')
      .select('id')
      .where('name', 'in', [...normalizedTags])
      .execute();

    if (tagRows.length === 0) return;
    await tx
      .insertInto('item_tags')
      .values(tagRows.map((row) => ({ item_id: itemId, tag_id: row.id })))
      .onConflict((oc) => oc.columns(['item_id', 'tag_id']).doNothing())
      .execute();
  }

  async listNamesByItemId(db: Executor, itemId: string): Promise<string[]> {
    const rows = await db
      .selectFrom('item_tags as it')
      .innerJoin('tags as t', 't.id', 'it.tag_id')
      .select('t.name')
      .where('it.item_id', '=', itemId)
      .orderBy('t.name', 'asc')
      .execute();
    return rows.map((r) => r.name);
  }

  async listNamesByItemIds(db: Executor, itemIds: readonly string[]): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    if (itemIds.length === 0) return map;

    const rows = await db
      .selectFrom('item_tags as it')
      .innerJoin('tags as t', 't.id', 'it.tag_id')
      .select(['it.item_id as itemId', 't.name'])
      .where('it.item_id', 'in', [...itemIds])
      .orderBy('t.name', 'asc')
      .execute();

    for (const row of rows) {
      const list = map.get(row.itemId);
      if (list) list.push(row.name);
      else map.set(row.itemId, [row.name]);
    }
    return map;
  }
}
