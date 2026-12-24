import type { Db, Tx } from '@chula-marketplace/db';
import { LIMITS } from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

type Executor = Db | Tx;

export interface StuckHealthMetrics {
  stuckImages: number;
  stuckAvatars: number;
  stuckOutbox: number;
  oldestPendingOutboxSeconds: number;
}

/**
 * SQL operations for scheduled hourly/nightly maintenance and disaster-recovery jobs.
 * Nightly steps run under app_owner; hourly/reindex run under app_api.
 */
@Injectable()
export class MaintenanceRepository {
  /**
   * Claims up to `limit` expired-in-grace ACTIVE listings whose active seller has not yet
   * received an expiry reminder, stamping reminder_sent_at atomically.
   */
  async claimExpiryReminderBatch(tx: Tx, limit = 200): Promise<string[]> {
    const result = await sql<{ id: string }>`
      WITH due AS (
        SELECT i.id
        FROM items i
        JOIN users u ON u.id = i.seller_id
        WHERE i.status = 'ACTIVE'
          AND i.expires_at <= NOW()
          AND i.expires_at > NOW() - make_interval(hours => ${LIMITS.graceHours})
          AND i.reminder_sent_at IS NULL
          AND u.status = 'ACTIVE'
        ORDER BY i.expires_at
        LIMIT ${limit}
        FOR UPDATE OF i SKIP LOCKED
      )
      UPDATE items i
      SET reminder_sent_at = NOW()
      FROM due
      WHERE i.id = due.id
      RETURNING i.id
    `.execute(tx);
    return result.rows.map((r) => r.id);
  }

  /** The database clock, which stamps updated_at; jobs compare against it rather than the API host's. */
  async databaseNow(db: Executor): Promise<Date> {
    const res = await sql<{ now: Date }>`SELECT NOW() AS now`.execute(db);
    return res.rows[0]!.now;
  }

  /** Nightly step 1: creates upcoming monthly access_logs partitions and drops expired ones. */
  async maintainAccessLogPartitions(tx: Tx): Promise<void> {
    await sql`SELECT maintain_access_log_partitions()`.execute(tx);
  }

  /** Nightly step 2: deletes expired, revoked (>1d), or idle sessions. */
  async deleteStaleSessions(tx: Tx, idleDays: number): Promise<number> {
    const res = await sql`
      DELETE FROM sessions
      WHERE expires_at < NOW()
         OR revoked_at < NOW() - INTERVAL '1 day'
         OR last_active_at < NOW() - make_interval(days => ${idleDays})
    `.execute(tx);
    return Number(res.numAffectedRows ?? 0);
  }

  /** Nightly step 3: deletes non-held ended listings older than 90 days (cascades children). */
  async deleteOldEndedListings(tx: Tx): Promise<number> {
    const res = await sql`
      DELETE FROM items
      WHERE ended_at < NOW() - make_interval(days => ${LIMITS.endedRetentionDays})
        AND NOT legal_hold
    `.execute(tx);
    return Number(res.numAffectedRows ?? 0);
  }

  /** Nightly step 4: deletes DELETED users (> 90 days) without legal-held items, plus old erasure snapshots. */
  async deleteOldErasedAccounts(tx: Tx): Promise<{ users: number; erasures: number }> {
    const usersRes = await sql`
      DELETE FROM users u
      WHERE u.status = 'DELETED'
        AND u.deleted_at < NOW() - make_interval(days => ${LIMITS.endedRetentionDays})
        AND NOT EXISTS (
          SELECT 1
          FROM items i
          WHERE i.seller_id = u.id
            AND i.legal_hold
        )
    `.execute(tx);
    const erasuresRes = await sql`
      DELETE FROM erasures
      WHERE erased_at < NOW() - make_interval(days => ${LIMITS.endedRetentionDays})
    `.execute(tx);
    return {
      users: Number(usersRes.numAffectedRows ?? 0),
      erasures: Number(erasuresRes.numAffectedRows ?? 0),
    };
  }

  /** Nightly step 5: deletes anonymous analytics rows older than 30 days. */
  async deleteOldAnalytics(tx: Tx): Promise<number> {
    const res = await sql`
      DELETE FROM analytics_events
      WHERE created_at < NOW() - INTERVAL '30 days'
    `.execute(tx);
    return Number(res.numAffectedRows ?? 0);
  }

  /** Nightly step 6: deletes completed outbox rows older than 7 days. */
  async deleteOldDoneOutbox(tx: Tx): Promise<number> {
    const res = await sql`
      DELETE FROM outbox
      WHERE done_at < NOW() - INTERVAL '7 days'
    `.execute(tx);
    return Number(res.numAffectedRows ?? 0);
  }

  /**
   * Nightly step 7: deletes unused non-predefined tags.
   *
   * A listing's tags are written by TagsRepository.replaceForItem, which writes item_tags before it
   * reads or inserts any tag. The SHARE lock waits for every transaction that has started doing that
   * and holds back new ones until this step commits, so the check below sees every tag a listing is
   * about to use. Without it, a tag attached by an uncommitted publish looks unused and is deleted,
   * and the delete cascades to that listing's item_tags row once the publish commits.
   */
  async deleteUnusedTags(tx: Tx): Promise<number> {
    await sql`LOCK TABLE item_tags IN SHARE MODE`.execute(tx);
    const res = await sql`
      DELETE FROM tags t
      WHERE NOT is_predefined
        AND NOT EXISTS (SELECT 1 FROM item_tags it WHERE it.tag_id = t.id)
    `.execute(tx);
    return Number(res.numAffectedRows ?? 0);
  }

  /** Nightly step 8 helper: returns all live item IDs and those updated in the last 48 hours. */
  async listLiveItemIdsForReconcile(
    db: Executor,
  ): Promise<{ liveIds: Set<string>; recentlyUpdatedIds: string[] }> {
    const res = await sql<{ id: string; recentlyUpdated: boolean }>`
      SELECT i.id,
             (i.updated_at > NOW() - INTERVAL '48 hours') AS "recentlyUpdated"
      FROM items i
      WHERE i.status = 'ACTIVE'
        AND i.expires_at > NOW()
        AND EXISTS (
          SELECT 1 FROM item_images im
          WHERE im.item_id = i.id AND im.purge_status = 'NONE'
        )
    `.execute(db);

    const liveIds = new Set<string>();
    const recentlyUpdatedIds: string[] = [];
    for (const row of res.rows) {
      liveIds.add(row.id);
      if (row.recentlyUpdated) recentlyUpdatedIds.push(row.id);
    }
    return { liveIds, recentlyUpdatedIds };
  }

  /** Nightly step 9 helper: returns all active/pending storage object keys in item_images and user_avatars. */
  async listRetainedStorageKeys(db: Executor): Promise<{
    itemKeys: Set<string>;
    avatarKeys: Set<string>;
  }> {
    const [imgRes, avRes] = await Promise.all([
      sql<{ objectKey: string; thumbKey: string }>`
        SELECT object_key AS "objectKey", thumb_key AS "thumbKey"
        FROM item_images
        WHERE purge_status IN ('NONE', 'PENDING')
      `.execute(db),
      sql<{ objectKey: string }>`
        SELECT object_key AS "objectKey"
        FROM user_avatars
        WHERE purge_status IN ('NONE', 'PENDING')
      `.execute(db),
    ]);

    const itemKeys = new Set<string>();
    for (const r of imgRes.rows) {
      itemKeys.add(r.objectKey);
      itemKeys.add(r.thumbKey);
    }
    const avatarKeys = new Set<string>(avRes.rows.map((r) => r.objectKey));
    return { itemKeys, avatarKeys };
  }

  /** Nightly step 10: inspects stuck purges (>= 10 attempts) and stuck/stale outbox rows. */
  async getStuckHealthMetrics(db: Executor): Promise<StuckHealthMetrics> {
    const [imgRes, avRes, outboxRes] = await Promise.all([
      sql<{ count: number }>`
        SELECT COUNT(*)::int AS count
        FROM item_images ii
        JOIN items i ON i.id = ii.item_id
        WHERE ii.purge_status = 'PENDING'
          AND ii.purge_attempts >= 10
          AND i.legal_hold = FALSE
      `.execute(db),
      sql<{ count: number }>`
        SELECT COUNT(*)::int AS count
        FROM user_avatars
        WHERE purge_status = 'PENDING' AND purge_attempts >= 10
      `.execute(db),
      sql<{ stuck: number; oldestSeconds: number }>`
        SELECT COUNT(*) FILTER (WHERE attempts >= 10)::int AS stuck,
               COALESCE(
                 EXTRACT(EPOCH FROM (NOW() - MIN(created_at)))::int,
                 0
               ) AS "oldestSeconds"
        FROM outbox
        WHERE done_at IS NULL
      `.execute(db),
    ]);

    return {
      stuckImages: imgRes.rows[0]?.count ?? 0,
      stuckAvatars: avRes.rows[0]?.count ?? 0,
      stuckOutbox: outboxRes.rows[0]?.stuck ?? 0,
      oldestPendingOutboxSeconds: Math.max(0, outboxRes.rows[0]?.oldestSeconds ?? 0),
    };
  }

  /** Nightly step 11: deletes decided takedown requests past TAKEDOWN_RETENTION_DAYS (never pending). */
  async deleteOldDecidedTakedowns(tx: Tx, retentionDays: number): Promise<number> {
    const res = await sql`
      DELETE FROM takedown_requests
      WHERE decided_at IS NOT NULL
        AND decided_at < NOW() - make_interval(days => ${retentionDays})
    `.execute(tx);
    return Number(res.numAffectedRows ?? 0);
  }

  /** Nightly step 12: deletes announcements ended or cancelled more than 365 days ago. */
  async deleteOldAnnouncements(tx: Tx): Promise<number> {
    const res = await sql`
      DELETE FROM announcements
      WHERE COALESCE(cancelled_at, ends_at) < NOW() - INTERVAL '365 days'
    `.execute(tx);
    return Number(res.numAffectedRows ?? 0);
  }

  /** Nightly step 13: deletes expired pending notification email verifications. */
  async deleteExpiredEmailVerifications(tx: Tx): Promise<number> {
    const res = await sql`
      DELETE FROM notification_email_verifications
      WHERE expires_at < NOW()
    `.execute(tx);
    return Number(res.numAffectedRows ?? 0);
  }

  /** Nightly step 14: deletes notifications older than notificationRetentionDays (90 days). */
  async deleteOldNotifications(tx: Tx): Promise<number> {
    const res = await sql`
      DELETE FROM notifications
      WHERE created_at < NOW() - make_interval(days => ${LIMITS.notificationRetentionDays})
    `.execute(tx);
    return Number(res.numAffectedRows ?? 0);
  }

  /** Reapply-erasures job (owner role): finds erased user IDs whose users row is not yet DELETED. */
  async listUnappliedErasureUserIds(db: Executor): Promise<string[]> {
    const res = await sql<{ userId: string }>`
      SELECT e.user_id AS "userId"
      FROM erasures e
      JOIN users u ON u.id = e.user_id
      WHERE u.status <> 'DELETED'
    `.execute(db);
    return res.rows.map((r) => r.userId);
  }
}
