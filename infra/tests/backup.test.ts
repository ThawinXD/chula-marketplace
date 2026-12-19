// The backup image (infra/backup) against real containers: a migrated Postgres 17 holding data, a
// restic repository inside the backup container, and a second, empty Postgres 17 to restore into.
// The tests run in order and share state: each backup changes what the later tests see.
import { randomUUID } from 'node:crypto';
import { insertItem, insertRow, insertUser, startDatabase, type TestDatabase } from '@chula-marketplace/db/testing';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import pg from 'pg';
import type { StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildBackupImage, ipOf, run } from './helpers.ts';

interface Snapshot {
  id: string;
  time: string;
  hostname: string;
  paths: string[];
  tags?: string[];
}

let source: TestDatabase;                  // the "production" database
let sourceClient: pg.Client;
let target: StartedPostgreSqlContainer;    // an empty database on a "new machine"
let targetClient: pg.Client;
let tools: StartedTestContainer;           // the backup image, kept running; each test execs in it
let sourceUrl: string;
let targetUrl: string;

const backup = (env: Record<string, string> = {}) => run(tools, ['backup.sh'], env);
const restore = (...args: string[]) => run(tools, ['restore.sh', ...args], { RESTORE_TARGET_URL: targetUrl });

async function snapshots(): Promise<Snapshot[]> {
  const result = await run(tools, ['restic', 'snapshots', '--json']);
  expect(result.exitCode, result.stderr).toBe(0);
  return JSON.parse(result.stdout) as Snapshot[];
}

/** Everything a restore must bring back: structure, grants, sequences, and every row. */
async function fingerprint(c: pg.Client) {
  const rows = async (sql: string) => (await c.query(sql)).rows;
  const tables: string[] = (
    await rows(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY 1`)
  ).map((r) => r.relname as string);
  const data: Record<string, unknown> = {};
  for (const table of tables) {
    [data[table]] = await rows(
      `SELECT count(*)::int AS n, md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS hash FROM "${table}" t`,
    );
  }
  return {
    relations: await rows(`SELECT c.relname, c.relkind::text, coalesce(c.relacl::text, '') AS acl
                           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                           WHERE n.nspname = 'public' ORDER BY 1`),
    functions: await rows(`SELECT p.proname, coalesce(p.proacl::text, '') AS acl
                           FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                           WHERE n.nspname = 'public' ORDER BY 1`),
    // A dump stores each CHECK as text, and Postgres flattens nested ANDs when it reads the text
    // back: ((a AND b) AND c) returns as (a AND b AND c). Compare definitions without parentheses.
    constraints: await rows(`SELECT conrelid::regclass::text AS rel, conname, contype::text,
                                    translate(pg_get_constraintdef(c.oid), '()', '') AS def
                             FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
                             WHERE n.nspname = 'public' ORDER BY 1, 2`),
    schema: await rows(`SELECT pg_get_userbyid(nspowner) AS owner, nspacl::text AS acl
                        FROM pg_namespace WHERE nspname = 'public'`),
    sequences: await rows(`SELECT sequencename, last_value::text FROM pg_sequences
                           WHERE schemaname = 'public' ORDER BY 1`),
    data,
  };
}

/** Adds a user, a live listing and the log and outbox rows that come with it. */
async function addListing(title: string) {
  const sellerId = await insertUser(sourceClient);
  const itemId = await insertItem(sourceClient, sellerId, { title });
  await insertRow(sourceClient, 'access_logs', {
    event_type: 'LISTING_CREATED', actor_type: 'USER', actor_id: sellerId, target_id: itemId,
    ip_address: '203.0.113.7', metadata: { requestId: 'test' },
  });
  await insertRow(sourceClient, 'outbox', { topic: 'SEARCH_SYNC', payload: { itemId } });
}

/** restic's --time format, `days` ago. */
function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 19).replace('T', ' ');
}

beforeAll(async () => {
  const image = buildBackupImage();
  [source, target] = await Promise.all([
    startDatabase(),
    new PostgreSqlContainer('postgres:17')
      .withDatabase('marketplace').withUsername('app_owner').withPassword('test-only')
      .withEnvironment({ TZ: 'UTC', PGTZ: 'UTC' })
      .start(),
  ]);
  sourceUrl = `postgres://app_owner:test-only@${ipOf(source.container)}:5432/marketplace?sslmode=disable`;
  targetUrl = `postgres://app_owner:test-only@${ipOf(target)}:5432/marketplace?sslmode=disable`;
  tools = await image
    .withCommand(['sleep', 'infinity'])
    .withEnvironment({
      PG_OWNER_URL: sourceUrl,
      RESTIC_REPOSITORY: '/repo',
      RESTIC_PASSWORD_FILE: '/run/secrets/restic_password',
    })
    .withCopyContentToContainer([{ content: 'test-only-restic-password', target: '/run/secrets/restic_password' }])
    .start();
  expect((await run(tools, ['restic', 'init'])).exitCode).toBe(0);

  sourceClient = await source.connect();
  targetClient = new pg.Client({ connectionString: target.getConnectionUri() });
  await targetClient.connect();
  await addListing('ตู้เย็นมินิ Sharp 1.7 คิว');
  await addListing('พัดลม Hatari 16 นิ้ว');
});

afterAll(async () => {
  await sourceClient?.end();
  await targetClient?.end();
  await Promise.all([tools?.stop(), target?.stop(), source?.container.stop()]);
});

describe('backup.sh', () => {
  it('stops with a hint when the repository has never been created', async () => {
    const result = await backup({ RESTIC_REPOSITORY: '/no-repository-here' });
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('restic init');
  });

  it('rejects an unknown BACKUP_TAG', async () => {
    const result = await backup({ BACKUP_TAG: 'weekly' });
    expect(result.exitCode).toBe(2);
    expect(await snapshots()).toEqual([]);
  });

  it('saves a nightly snapshot in the one marketplace group, and checks the repository', async () => {
    const result = await backup();
    expect(result.exitCode, result.output).toBe(0);
    expect(result.output).toContain('no errors were found');            // restic check
    const [snapshot] = await snapshots();
    expect(snapshot).toMatchObject({ hostname: 'marketplace', paths: ['/marketplace.dump'], tags: ['nightly'] });
  });

  it('never saves a snapshot when pg_dump fails', async () => {
    const before = (await snapshots()).length;
    const result = await backup({ PG_OWNER_URL: sourceUrl.replace('test-only@', 'wrong-password@') });
    expect(result.exitCode).not.toBe(0);
    expect(await snapshots()).toHaveLength(before);
  });

  it('prunes only on nightly runs, and keeps 21 days of snapshots of both kinds', async () => {
    // Snapshots from earlier days, as cron and deploy.sh would have left them.
    for (const [days, tag] of [[30, 'nightly'], [25, 'pre-deploy'], [10, 'pre-deploy'], [3, 'nightly']] as const) {
      const old = await run(tools, ['sh', '-c',
        `echo old | restic backup --stdin --stdin-filename marketplace.dump --host marketplace --tag ${tag} --time "${daysAgo(days)}"`]);
      expect(old.exitCode, old.output).toBe(0);
    }

    // A deploy's backup doesn't prune, so the 30- and 25-day-old snapshots survive it.
    expect((await backup({ BACKUP_TAG: 'pre-deploy' })).exitCode).toBe(0);
    expect(await snapshots()).toHaveLength(6);                         // 1 earlier + 4 old + this one

    // The next nightly run forgets both, whatever their tag, and keeps everything from the last 21 days.
    await addListing('หม้อหุงข้าว Toshiba 1 ลิตร');
    const nightly = await backup();
    expect(nightly.exitCode, nightly.output).toBe(0);
    const ages = (await snapshots()).map((s) => Math.round((Date.now() - Date.parse(s.time)) / 86_400_000));
    expect(ages.sort((a, b) => a - b)).toEqual([0, 0, 0, 3, 10]);
  });

  it('backs up on the erasure tag only when an account was erased since the newest snapshot', async () => {
    const newest = async () => Math.max(...(await snapshots()).map((s) => Date.parse(s.time)));
    const eraseAt = (at: number) =>
      sourceClient.query(`INSERT INTO erasures (user_id, erased_at) VALUES ($1, $2)`, [randomUUID(), new Date(at)]);
    const count = (await snapshots()).length;

    // Erased well before the newest snapshot, so already in it: nothing to do.
    await eraseAt((await newest()) - 10 * 60_000);
    let result = await backup({ BACKUP_TAG: 'erasure' });
    expect(result.exitCode, result.output).toBe(0);
    expect(result.stdout).toContain('nothing to do');
    expect(await snapshots()).toHaveLength(count);

    // Erased 2 minutes before the newest snapshot began: it may have committed after the dump
    // started, so it counts. The run backs up and prunes nothing.
    await eraseAt((await newest()) - 2 * 60_000);
    result = await backup({ BACKUP_TAG: 'erasure' });
    expect(result.exitCode, result.output).toBe(0);
    const all = await snapshots();
    expect(all).toHaveLength(count + 1);
    expect(all.find((s) => Date.parse(s.time) === Math.max(...all.map((x) => Date.parse(x.time))))?.tags).toEqual(['erasure']);
  });

  it('skips opening the repository on idle erasure checks using the local stamp, scoped per repository', async () => {
    // Keep only an erasure older than the 5-minute safety margin, then take a backup to stamp now.
    await sourceClient.query(`DELETE FROM erasures`);
    await sourceClient.query(`INSERT INTO erasures (user_id, erased_at) VALUES ($1, NOW() - interval '10 minutes')`, [randomUUID()]);
    expect((await backup()).exitCode).toBe(0);
    const count = (await snapshots()).length;

    // A broken password proves restic is never called when Postgres shows no newer erasure.
    const idle = await backup({ BACKUP_TAG: 'erasure', RESTIC_PASSWORD_FILE: '/dev/null' });
    expect(idle.exitCode, idle.output).toBe(0);
    expect(idle.stdout).toContain('nothing to do');
    expect(await snapshots()).toHaveLength(count);

    // Another repository URL never reuses /repo's stamp file.
    const otherRepo = await backup({ BACKUP_TAG: 'erasure', RESTIC_REPOSITORY: '/no-repository-here' });
    expect(otherRepo.exitCode).toBe(1);
    expect(otherRepo.stderr).toContain('restic init');
  });

  it('falls back to a read-only --no-lock lookup when the local stamp is missing and repopulates it', async () => {
    expect((await run(tools, ['chmod', '-R', 'a+rX', '/repo'])).exitCode).toBe(0);
    const stateDir = '/tmp/erasure-ro-state';
    const cacheDir = '/tmp/erasure-ro-cache';
    await run(tools, ['rm', '-rf', stateDir, cacheDir]);

    // Running as postgres against a read-only /repo fails if restic tries to write a lock file.
    const cold = await tools.exec(['backup.sh'], {
      user: 'postgres',
      env: { BACKUP_TAG: 'erasure', BACKUP_STATE_DIR: stateDir, RESTIC_CACHE_DIR: cacheDir },
    });
    expect(cold.exitCode, cold.output).toBe(0);
    expect(cold.stdout).toContain('nothing to do');

    // The fallback populated the local stamp, so the next check skips restic completely.
    const warm = await tools.exec(['backup.sh'], {
      user: 'postgres',
      env: {
        BACKUP_TAG: 'erasure',
        BACKUP_STATE_DIR: stateDir,
        RESTIC_CACHE_DIR: cacheDir,
        RESTIC_PASSWORD_FILE: '/dev/null',
      },
    });
    expect(warm.exitCode, warm.output).toBe(0);
    expect(warm.stdout).toContain('nothing to do');
  });
});

describe('restore.sh', () => {
  it('refuses to run without --yes', async () => {
    const result = await restore('latest');
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('Stop the API first');
  });

  it('restores the newest snapshot into an empty database on a new machine, exactly', async () => {
    const result = await restore('latest', '--yes');
    expect(result.exitCode, result.output).toBe(0);
    expect(await fingerprint(targetClient)).toEqual(await fingerprint(sourceClient));

    // app_api was created, without a password, and has exactly its grants back.
    const { rows } = await targetClient.query(`SELECT rolcanlogin, rolpassword IS NULL AS no_password FROM pg_authid WHERE rolname = 'app_api'`);
    expect(rows).toEqual([{ rolcanlogin: true, no_password: true }]);
    const grants = await targetClient.query(`SELECT has_table_privilege('app_api', 'access_logs', 'INSERT') AS can_insert,
                                                    has_table_privilege('app_api', 'access_logs', 'UPDATE') AS can_update,
                                                    has_table_privilege('app_api', 'erasures', 'SELECT') AS can_read_erasures`);
    expect(grants.rows).toEqual([{ can_insert: true, can_update: false, can_read_erasures: false }]);
  });

  it('replaces a database that has drifted, including tables the backup never had', async () => {
    await targetClient.query(`CREATE TABLE from_a_bad_migration (id int)`);
    await targetClient.query(`UPDATE items SET title = 'changed after the backup'`);
    const result = await restore('latest', '--yes');
    expect(result.exitCode, result.output).toBe(0);
    expect(await fingerprint(targetClient)).toEqual(await fingerprint(sourceClient));
  });

  it('restores a chosen snapshot by its ID', async () => {
    const preDeploy = (await snapshots()).find((s) => s.tags?.includes('pre-deploy') && Date.now() - Date.parse(s.time) < 3_600_000)!;
    const result = await restore(preDeploy.id, '--yes');
    expect(result.exitCode, result.output).toBe(0);
    // The pre-deploy snapshot was taken before the third listing.
    const { rows } = await targetClient.query(`SELECT title FROM items`);
    expect(rows.map((r) => r.title as string).sort()).toEqual(['ตู้เย็นมินิ Sharp 1.7 คิว', 'พัดลม Hatari 16 นิ้ว']);
  });

  it("needs only read access to the repository, like the restore drill's temporary key", async () => {
    await targetClient.query(`UPDATE items SET title = 'changed after the backup'`);
    // The image's postgres user can read the repository but not write to it, not even a lock file.
    expect((await run(tools, ['chmod', '-R', 'a+rX', '/repo'])).exitCode).toBe(0);
    const asReader = (command: string[]) => tools.exec(command, { user: 'postgres', env: { RESTORE_TARGET_URL: targetUrl } });
    expect((await asReader(['restic', 'snapshots'])).stderr).toContain('unable to create lock');

    const result = await asReader(['restore.sh', 'latest', '--yes']);
    expect(result.exitCode, result.output).toBe(0);
    expect(await fingerprint(targetClient)).toEqual(await fingerprint(sourceClient));
  });

  it('leaves the database exactly as it was when the restore fails', async () => {
    await targetClient.query(`CREATE TABLE marker (note text)`);
    await targetClient.query(`INSERT INTO marker VALUES ('still here')`);
    const before = await fingerprint(targetClient);

    const result = await restore('0123abcd', '--yes');                 // no such snapshot
    expect(result.exitCode).not.toBe(0);
    expect(await fingerprint(targetClient)).toEqual(before);
  });

  it('keeps the erasures recorded after the snapshot, so they can be re-applied', async () => {
    const { rows: users } = await sourceClient.query<{ id: string; google_id: string; email: string }>(
      `SELECT id, google_id, email FROM users ORDER BY id`,
    );
    const [inSnapshot, afterSnapshot] = users;
    // An erasures row the snapshot already has.
    await sourceClient.query(`INSERT INTO erasures (user_id, google_id, email) VALUES ($1, $2, $3)`,
      [inSnapshot!.id, inSnapshot!.google_id, inSnapshot!.email]);
    expect((await backup()).exitCode).toBe(0);
    expect((await restore('latest', '--yes')).exitCode).toBe(0);

    // An account erased after the snapshot: only the database being replaced records it.
    await targetClient.query(`INSERT INTO erasures (user_id, google_id, email, erased_at) VALUES ($1, $2, $3, '2026-12-01T00:00:00Z')`,
      [afterSnapshot!.id, afterSnapshot!.google_id, afterSnapshot!.email]);
    const erasures = async () => (await targetClient.query(`SELECT user_id, google_id, email, erased_at FROM erasures ORDER BY user_id`)).rows;
    const recorded = await erasures();
    expect(recorded.map((r) => r.user_id)).toEqual(expect.arrayContaining([inSnapshot!.id, afterSnapshot!.id]));

    const result = await restore('latest', '--yes');
    expect(result.exitCode, result.output).toBe(0);
    expect(await erasures()).toEqual(recorded);                        // both rows, once each, unchanged
    // The snapshot brought that account's personal data back, which reapply-erasures then removes.
    const { rows } = await targetClient.query(`SELECT google_id FROM users WHERE id = $1`, [afterSnapshot!.id]);
    expect(rows[0].google_id).toBe(afterSnapshot!.google_id);
  });

  it('refuses a snapshot with no erasures table when there are erasures to keep', async () => {
    // A snapshot of an empty database: the server's default `postgres` database.
    const empty = await backup({ PG_OWNER_URL: sourceUrl.replace('/marketplace?', '/postgres?'), BACKUP_TAG: 'pre-deploy' });
    expect(empty.exitCode, empty.output).toBe(0);
    const newest = (await snapshots()).sort((a, b) => Date.parse(b.time) - Date.parse(a.time))[0]!;
    const before = await fingerprint(targetClient);                    // holds the two erasures rows

    const result = await restore(newest.id, '--yes');
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr).toContain('would be lost');
    expect(await fingerprint(targetClient)).toEqual(before);
  });
});
