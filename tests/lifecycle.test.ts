// Derived listing phases (LLD §3.1 item_phases, HLD §3.3) and access-log partition upkeep (LLD §3.2).
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { insertItem, insertUser, startDatabase, type TestDatabase } from './helpers/db.js';

let db: TestDatabase;
let c: pg.Client;

beforeAll(async () => {
  db = await startDatabase();
  c = await db.connect();
});

afterAll(async () => {
  await c?.end();
  await db?.container.stop();
});

const HOUR = 3600 * 1000;
const hoursFromNow = (h: number) => new Date(Date.now() + h * HOUR);

describe('item_phases', () => {
  it.each([
    ['LIVE', { expires_at: hoursFromNow(1) }],
    ['GRACE', { expires_at: hoursFromNow(-1) }],
    ['GRACE', { expires_at: hoursFromNow(-71) }],
    ['DUE_FOR_PURGE', { expires_at: hoursFromNow(-73) }],
    ['UNDER_REVIEW', { status: 'UNDER_REVIEW', expires_at: hoursFromNow(-100) }],
    ['ENDED', { status: 'SOLD', ended_at: new Date(), contact_links: null, expires_at: hoursFromNow(24) }],
    ['ENDED', { status: 'PURGED', ended_at: new Date(), contact_links: null, expires_at: hoursFromNow(-80) }],
  ])('derives %s', async (phase, fields) => {
    const seller = await insertUser(c);
    const id = await insertItem(c, seller, fields);
    const { rows } = await c.query(`SELECT phase FROM item_phases WHERE id = $1`, [id]);
    expect(rows).toEqual([{ phase }]);
  });
});

describe('maintain_access_log_partitions()', () => {
  /** First day of the UTC month `offset` months from now, as YYYYMM and as an ISO date. */
  function month(offset: number) {
    const now = new Date();
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
    const yyyymm = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    return { name: `access_logs_${yyyymm}`, iso: d.toISOString().slice(0, 10) };
  }

  async function partitions(): Promise<string[]> {
    const { rows } = await c.query<{ relname: string }>(
      `SELECT c.relname FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
       WHERE i.inhparent = 'access_logs'::regclass ORDER BY 1`,
    );
    return rows.map((r) => r.relname);
  }

  it('created this month and the next two when the migration ran', async () => {
    expect(await partitions()).toEqual([month(0).name, month(1).name, month(2).name]);
  });

  it('is safe to run again', async () => {
    await c.query(`SELECT maintain_access_log_partitions()`);
    expect(await partitions()).toEqual([month(0).name, month(1).name, month(2).name]);
  });

  it('drops partitions only once all their rows are more than 90 days old', async () => {
    for (const offset of [-5, -1]) {
      const m = month(offset);
      const next = month(offset + 1);
      await c.query(`CREATE TABLE ${m.name} PARTITION OF access_logs FOR VALUES FROM ('${m.iso}') TO ('${next.iso}')`);
    }
    await c.query(`SELECT maintain_access_log_partitions()`);
    // Five months back ended well over 90 days ago; last month ended at most a month ago.
    expect(await partitions()).toEqual([month(-1).name, month(0).name, month(1).name, month(2).name]);
  });

  it('uses UTC month boundaries even when the caller runs in Bangkok time', async () => {
    const last = month(2);
    await c.query(`DROP TABLE ${last.name}`);
    await c.query(`SET timezone = 'Asia/Bangkok'`);
    try {
      await c.query(`SELECT maintain_access_log_partitions()`);
    } finally {
      await c.query(`SET timezone = 'UTC'`);
    }
    const { rows } = await c.query<{ bound: string }>(
      `SELECT pg_get_expr(relpartbound, oid) AS bound FROM pg_class WHERE relname = $1`,
      [last.name],
    );
    expect(rows[0]!.bound).toContain(`FROM ('${last.iso} 00:00:00+00')`);
  });

  it('routes new rows into the current month', async () => {
    await c.query(`INSERT INTO access_logs (event_type, actor_type) VALUES ('NIGHTLY_RAN', 'SYSTEM')`);
    const { rows } = await c.query<{ partition: string }>(
      `SELECT tableoid::regclass::text AS partition FROM access_logs WHERE event_type = 'NIGHTLY_RAN'`,
    );
    expect(rows).toEqual([{ partition: month(0).name }]);
  });
});
