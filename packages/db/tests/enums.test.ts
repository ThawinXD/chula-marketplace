// Keeps every SQL CHECK enumeration in the migrations identical to its constant array
// in @chula-marketplace/shared. Adding or renaming a value in only one place fails CI.
import {
  ACTOR_TYPES,
  ANNOUNCEMENT_TONES,
  CONSENT_RECORD_TYPES,
  CONSENT_TYPES,
  ITEM_STATUSES,
  LEGAL_HOLD_REASONS,
  NOTIFICATION_KINDS,
  OUTBOX_TOPICS,
  PURGE_STATUSES,
  REMOVAL_REASONS,
  REPORT_REASONS,
  REPORT_STATUSES,
  TAKEDOWN_CHANNELS,
  TAKEDOWN_GROUNDS,
  TAKEDOWN_REJECT_REASONS,
  TAKEDOWN_REQUESTERS,
  TAKEDOWN_STATUSES,
  USER_ROLES,
  USER_STATUSES,
} from '@chula-marketplace/shared';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startDatabase, type TestDatabase } from './helpers/db.ts';

const EXPECTED_ENUM_CHECKS: Record<string, readonly string[]> = {
  'access_logs.actor_type': ACTOR_TYPES,
  'announcements.tone': ANNOUNCEMENT_TONES,
  'item_images.purge_status': PURGE_STATUSES,
  'items.legal_hold_reason': LEGAL_HOLD_REASONS,
  'items.removal_reason': REMOVAL_REASONS,
  'items.status': ITEM_STATUSES,
  'notifications.kind': NOTIFICATION_KINDS,
  'outbox.topic': OUTBOX_TOPICS,
  'reports.reason': REPORT_REASONS,
  'reports.status': REPORT_STATUSES,
  'takedown_requests.channel': TAKEDOWN_CHANNELS,
  'takedown_requests.grounds': TAKEDOWN_GROUNDS,
  'takedown_requests.reject_reason': TAKEDOWN_REJECT_REASONS,
  'takedown_requests.requester': TAKEDOWN_REQUESTERS,
  'takedown_requests.status': TAKEDOWN_STATUSES,
  'user_avatars.purge_status': PURGE_STATUSES,
  'user_consents.consent_type': CONSENT_TYPES,
  'user_consents.record_type': CONSENT_RECORD_TYPES,
  'users.banned_reason': REPORT_REASONS,
  'users.role': USER_ROLES,
  'users.status': USER_STATUSES,
};

/**
 * Extracts allowed literal values from Postgres's canonicalized `pg_get_constraintdef` output,
 * which formats `CHECK (col IN ('A', 'B'))` as `CHECK ((col = ANY (ARRAY['A'::text, 'B'::text])))`.
 */
function parseCheckInValues(definition: string): { column: string; values: string[] } | null {
  const match = definition.match(/^CHECK \(\((\w+) = ANY \(ARRAY\[([^\]]+)\]\)\)\)$/);
  if (!match) return null;
  const column = match[1]!;
  const values = [...match[2]!.matchAll(/'([^']+)'::text/g)].map((m) => m[1]!);
  return { column, values };
}

let database: TestDatabase;
let client: pg.Client;

beforeAll(async () => {
  database = await startDatabase();
  client = await database.connect();
});

afterAll(async () => {
  await client?.end();
  await database?.container.stop();
});

describe('SQL CHECK enumerations match @chula-marketplace/shared', () => {
  it('covers all 21 enumerated columns with identical allowed values', async () => {
    const { rows } = await client.query<{ table_name: string; definition: string }>(`
      SELECT c.relname AS table_name, pg_get_constraintdef(con.oid) AS definition
      FROM pg_constraint con
      JOIN pg_class c ON c.oid = con.conrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE con.contype = 'c'
        AND n.nspname = 'public'
        AND NOT con.conislocal IS FALSE
        AND c.relispartition = FALSE
      ORDER BY c.relname, con.conname
    `);

    const found: Record<string, string[]> = {};
    for (const row of rows) {
      const parsed = parseCheckInValues(row.definition);
      if (parsed) {
        found[`${row.table_name}.${parsed.column}`] = parsed.values;
      }
    }

    expect(Object.keys(found).sort()).toEqual(Object.keys(EXPECTED_ENUM_CHECKS).sort());
    for (const [key, expected] of Object.entries(EXPECTED_ENUM_CHECKS)) {
      expect(found[key], key).toEqual([...expected]);
    }
  });
});
