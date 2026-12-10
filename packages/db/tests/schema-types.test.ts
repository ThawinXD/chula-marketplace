// The generated table types (src/schema.ts, from `pnpm db:types`) describe what Kysely and
// node-postgres really return. Type-checking proves the queries compile; this proves the runtime agrees.
import { randomUUID } from 'node:crypto';
import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../src/index.ts';
import { startDatabase, type TestDatabase } from './helpers/db.ts';

let database: TestDatabase;
let db: Kysely<Database>;

beforeAll(async () => {
  database = await startDatabase();
  const pool = new pg.Pool({ connectionString: database.container.getConnectionUri() });
  db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
});

afterAll(async () => {
  await db?.destroy();
  await database?.container.stop();
});

describe('generated table types', () => {
  it('type the seed data', async () => {
    const categories = await db
      .selectFrom('categories')
      .select(['slug', 'name_th', 'sort_order'])
      .orderBy('sort_order')
      .execute();
    expect(categories.length).toBeGreaterThan(0);
    expect(typeof categories[0]!.sort_order).toBe('number');
  });

  it('describe BIGINT as a string, TIMESTAMPTZ as a Date and JSONB as parsed JSON', async () => {
    const itemId = randomUUID();
    const row = await db
      .insertInto('outbox')
      .values({ topic: 'SEARCH_SYNC', payload: { itemId } })
      .returning(['id', 'created_at', 'payload'])
      .executeTakeFirstOrThrow();
    expect(typeof row.id).toBe('string');
    expect(row.created_at).toBeInstanceOf(Date);
    expect(row.payload).toEqual({ itemId });
  });

  it('include the item_phases view', async () => {
    expect(await db.selectFrom('item_phases').select(['id', 'phase']).execute()).toEqual([]);
  });
});
