import type { Db, Tx } from '@chula-marketplace/db';
import {
  LIMITS,
  type ContactLinks,
  type EmailPreferences,
  type EmailPreferencesPatch,
  type ReportReason,
  type UserRole,
  type UserStatus,
} from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

type Executor = Db | Tx;

export interface UpsertGoogleUserInput {
  googleId: string;
  email: string | null;
  displayName: string | null;
  publicName: string | null;
  avatarUrl: string | null;
  isChulaVerified: boolean;
}

export interface UpsertedUserRow {
  id: string;
  role: UserRole;
  status: UserStatus;
  isChulaVerified: boolean;
  createdAt: Date;
  /** True when this call inserted the row (a new account), false when it updated an existing one. */
  created: boolean;
}

/** What the welcome email needs, read at send time. */
export interface UserWelcomeEmailRow {
  userId: string;
  email: string | null;
  /** The user's nickname, else their Google name: for the email greeting. */
  name: string | null;
  isChulaVerified: boolean;
  status: UserStatus;
}

export interface UserProfileRow {
  id: string;
  role: UserRole;
  email: string | null;
  displayName: string | null;
  publicName: string | null;
  customName: string | null;
  avatarObjectKey: string | null;
  defaultDormBuildingId: number | null;
  defaultContactLinks: ContactLinks | null;
  isChulaVerified: boolean;
  emailExpiryReminders: boolean;
  emailModerationNotices: boolean;
}

export interface UpdateProfileInput {
  customName?: string | null;
  defaultDormBuildingId?: number | null;
  defaultContactLinks?: ContactLinks | null;
}

export interface UserExportProfileRow {
  email: string | null;
  displayName: string | null;
  publicName: string | null;
  customName: string | null;
  googleAvatarUrl: string | null;
  uploadedAvatarKey: string | null;
  defaultDormBuildingId: number | null;
  defaultContactLinks: ContactLinks | null;
  isChulaVerified: boolean;
  createdAt: Date;
  emailExpiryReminders: boolean;
  emailModerationNotices: boolean;
}

export interface AdminUserRow {
  id: string;
  name: string | null;
  googleShortName: string | null;
  role: UserRole;
  status: UserStatus;
  isChulaVerified: boolean;
  createdAt: Date;
  lastActiveAt: Date | null;
  liveListings: number;
  listingsRemovedByAdmin: number;
  upheldReports: number;
  avatarObjectKey: string | null;
  bannedReason: ReportReason | null;
}

export interface AdminUsersFilter {
  q?: string;
  status?: UserStatus;
}

@Injectable()
export class UsersRepository {
  async findByGoogleIdForUpdate(
    tx: Tx,
    googleId: string,
  ): Promise<{ id: string; isChulaVerified: boolean } | null> {
    const row = await tx
      .selectFrom('users')
      .select(['id', 'is_chula_verified as isChulaVerified'])
      .where('google_id', '=', googleId)
      .forUpdate()
      .executeTakeFirst();
    return row ?? null;
  }

  async upsertFromGoogle(tx: Tx, input: UpsertGoogleUserInput): Promise<UpsertedUserRow> {
    const row = await tx
      .insertInto('users')
      .values({
        google_id: input.googleId,
        email: input.email,
        display_name: input.displayName,
        public_name: input.publicName,
        avatar_url: input.avatarUrl,
        is_chula_verified: input.isChulaVerified,
      })
      .onConflict((oc) =>
        oc.column('google_id').doUpdateSet({
          email: sql`EXCLUDED.email`,
          display_name: sql`EXCLUDED.display_name`,
          public_name: sql`EXCLUDED.public_name`,
          avatar_url: sql`EXCLUDED.avatar_url`,
          is_chula_verified: sql`EXCLUDED.is_chula_verified`,
          updated_at: sql`NOW()`,
        }),
      )
      .returning([
        'id',
        'role',
        'status',
        'is_chula_verified as isChulaVerified',
        'created_at as createdAt',
        // xmax is 0 on a row version this statement inserted, and set on one ON CONFLICT updated, so
        // of two first sign-ins racing on the same Google account only the one that inserted sees true.
        sql<boolean>`(xmax = 0)`.as('created'),
      ])
      .executeTakeFirstOrThrow();

    return row;
  }

  async findWelcomeEmailContext(db: Executor, userId: string): Promise<UserWelcomeEmailRow | null> {
    const row = await db
      .selectFrom('users')
      .select([
        'id as userId',
        'email',
        sql<string | null>`COALESCE(custom_name, public_name)`.as('name'),
        'is_chula_verified as isChulaVerified',
        'status',
      ])
      .where('id', '=', userId)
      .executeTakeFirst();
    return row ?? null;
  }

  async findGoogleIdById(db: Executor, userId: string): Promise<string | null> {
    const row = await db
      .selectFrom('users')
      .select('google_id as googleId')
      .where('id', '=', userId)
      .executeTakeFirst();
    return row?.googleId ?? null;
  }

  async getProfile(db: Executor, userId: string): Promise<UserProfileRow | null> {
    const row = await db
      .selectFrom('users as u')
      .leftJoin('user_avatars as ua', (join) =>
        join.onRef('ua.user_id', '=', 'u.id').on('ua.purge_status', '=', 'NONE'),
      )
      .select([
        'u.id',
        'u.role',
        'u.email',
        'u.display_name as displayName',
        'u.public_name as publicName',
        'u.custom_name as customName',
        'ua.object_key as avatarObjectKey',
        'u.default_dorm_building_id as defaultDormBuildingId',
        'u.default_contact_links as defaultContactLinks',
        'u.is_chula_verified as isChulaVerified',
        'u.email_expiry_reminders as emailExpiryReminders',
        'u.email_moderation_notices as emailModerationNotices',
      ])
      .where('u.id', '=', userId)
      .executeTakeFirst();
    return row ?? null;
  }

  /**
   * Sets only the preferences given and returns all of them, or null when there is no such user.
   * Works on any account status; the caller decides who may change them.
   */
  async updateEmailPreferences(
    db: Executor,
    userId: string,
    patch: EmailPreferencesPatch,
  ): Promise<EmailPreferences | null> {
    const set: Record<string, unknown> = { updated_at: sql`NOW()` };
    if (patch.expiryReminders !== undefined) set['email_expiry_reminders'] = patch.expiryReminders;
    if (patch.moderationNotices !== undefined) set['email_moderation_notices'] = patch.moderationNotices;
    const row = await db
      .updateTable('users')
      .set(set)
      .where('id', '=', userId)
      .returning([
        'email_expiry_reminders as expiryReminders',
        'email_moderation_notices as moderationNotices',
      ])
      .executeTakeFirst();
    return row ?? null;
  }

  async updateDefaultContactLinks(
    tx: Tx,
    userId: string,
    contactLinks: ContactLinks | null,
  ): Promise<void> {
    await tx
      .updateTable('users')
      .set({
        default_contact_links: contactLinks,
        updated_at: sql`NOW()`,
      })
      .where('id', '=', userId)
      .execute();
  }

  async updateProfile(tx: Tx, userId: string, input: UpdateProfileInput): Promise<void> {
    const patch: Record<string, unknown> = { updated_at: sql`NOW()` };
    if (input.customName !== undefined) patch['custom_name'] = input.customName;
    if (input.defaultDormBuildingId !== undefined) {
      patch['default_dorm_building_id'] = input.defaultDormBuildingId;
    }
    if (input.defaultContactLinks !== undefined) {
      patch['default_contact_links'] = input.defaultContactLinks;
    }

    await tx.updateTable('users').set(patch).where('id', '=', userId).execute();
  }

  async findExportProfile(db: Executor, userId: string): Promise<UserExportProfileRow | null> {
    const row = await db
      .selectFrom('users as u')
      .leftJoin('user_avatars as ua', (join) =>
        join.onRef('ua.user_id', '=', 'u.id').on('ua.purge_status', '=', 'NONE'),
      )
      .select([
        'u.email',
        'u.display_name as displayName',
        'u.public_name as publicName',
        'u.custom_name as customName',
        'u.avatar_url as googleAvatarUrl',
        'ua.object_key as uploadedAvatarKey',
        'u.default_dorm_building_id as defaultDormBuildingId',
        'u.default_contact_links as defaultContactLinks',
        'u.is_chula_verified as isChulaVerified',
        'u.created_at as createdAt',
        'u.email_expiry_reminders as emailExpiryReminders',
        'u.email_moderation_notices as emailModerationNotices',
      ])
      .where('u.id', '=', userId)
      .executeTakeFirst();
    return row ?? null;
  }

  /**
   * Evaluates auto-hide report eligibility against the database clock:
   * Chula-verified accounts or accounts older than reporterMinAccountAgeDays (7 days).
   */
  async isEligibleAutoHideReporter(tx: Tx, userId: string): Promise<boolean> {
    const result = await sql<{ eligible: boolean }>`
      SELECT (
        is_chula_verified
        OR created_at < NOW() - make_interval(days => ${LIMITS.reporterMinAccountAgeDays})
      ) AS eligible
      FROM users
      WHERE id = ${userId}
    `.execute(tx);
    return result.rows[0]?.eligible ?? false;
  }

  async scrubForErasure(tx: Tx, userId: string): Promise<void> {
    await tx
      .updateTable('users')
      .set({
        google_id: null,
        email: null,
        display_name: null,
        public_name: null,
        custom_name: null,
        default_dorm_building_id: null,
        default_contact_links: null,
        avatar_url: null,
        banned_reason: null,
        status: 'DELETED',
        deleted_at: sql`NOW()`,
        updated_at: sql`NOW()`,
      })
      .where('id', '=', userId)
      .execute();
  }

  async findForUpdateWithStatus(
    tx: Tx,
    userId: string,
  ): Promise<{ id: string; role: UserRole; status: UserStatus; email: string | null } | null> {
    const row = await tx
      .selectFrom('users')
      .select(['id', 'role', 'status', 'email'])
      .where('id', '=', userId)
      .forUpdate()
      .executeTakeFirst();
    return row ?? null;
  }

  async banUser(tx: Tx, userId: string, reason: ReportReason): Promise<void> {
    await tx
      .updateTable('users')
      .set({
        status: 'BANNED',
        banned_reason: reason,
        updated_at: sql`NOW()`,
      })
      .where('id', '=', userId)
      .execute();
  }

  async clearCustomName(tx: Tx, userId: string): Promise<void> {
    await tx
      .updateTable('users')
      .set({
        custom_name: null,
        updated_at: sql`NOW()`,
      })
      .where('id', '=', userId)
      .execute();
  }

  /**
   * Lists users for the admin console using the strict AdminUser projection:
   * never selects or searches email, Google display_name, Google avatar_url, or default_contact_links.
   */
  async listForAdmin(db: Executor, filter: AdminUsersFilter): Promise<AdminUserRow[]> {
    const statusClause = filter.status ? sql`AND u.status = ${filter.status}` : sql``;
    let queryClause = sql``;
    if (filter.q && filter.q.length > 0) {
      if (UUID_RE.test(filter.q)) {
        queryClause = sql`AND u.id = ${filter.q}::uuid`;
      } else {
        const pattern = `%${escapeLike(filter.q)}%`;
        queryClause = sql`AND (u.custom_name ILIKE ${pattern} ESCAPE '\\' OR u.public_name ILIKE ${pattern} ESCAPE '\\')`;
      }
    }

    const res = await sql<AdminUserRow>`
      SELECT u.id,
             COALESCE(u.custom_name, u.public_name) AS name,
             u.public_name AS "googleShortName",
             u.role,
             u.status,
             u.is_chula_verified AS "isChulaVerified",
             u.created_at AS "createdAt",
             (SELECT MAX(s.last_active_at) FROM sessions s WHERE s.user_id = u.id) AS "lastActiveAt",
             (SELECT COUNT(*)::int FROM items i WHERE i.seller_id = u.id AND i.status = 'ACTIVE' AND i.expires_at > NOW()) AS "liveListings",
             (SELECT COUNT(*)::int FROM items i WHERE i.seller_id = u.id AND i.status = 'REMOVED_BY_ADMIN') AS "listingsRemovedByAdmin",
             (SELECT COUNT(*)::int FROM reports r JOIN items i ON i.id = r.item_id WHERE i.seller_id = u.id AND r.status = 'UPHELD') AS "upheldReports",
             ua.object_key AS "avatarObjectKey",
             u.banned_reason AS "bannedReason"
      FROM users u
      LEFT JOIN user_avatars ua ON ua.user_id = u.id AND ua.purge_status = 'NONE'
      WHERE TRUE
        ${statusClause}
        ${queryClause}
      ORDER BY u.created_at DESC
      LIMIT 100
    `.execute(db);
    return res.rows;
  }

  async findAdminById(db: Executor, userId: string): Promise<AdminUserRow | null> {
    const res = await sql<AdminUserRow>`
      SELECT u.id,
             COALESCE(u.custom_name, u.public_name) AS name,
             u.public_name AS "googleShortName",
             u.role,
             u.status,
             u.is_chula_verified AS "isChulaVerified",
             u.created_at AS "createdAt",
             (SELECT MAX(s.last_active_at) FROM sessions s WHERE s.user_id = u.id) AS "lastActiveAt",
             (SELECT COUNT(*)::int FROM items i WHERE i.seller_id = u.id AND i.status = 'ACTIVE' AND i.expires_at > NOW()) AS "liveListings",
             (SELECT COUNT(*)::int FROM items i WHERE i.seller_id = u.id AND i.status = 'REMOVED_BY_ADMIN') AS "listingsRemovedByAdmin",
             (SELECT COUNT(*)::int FROM reports r JOIN items i ON i.id = r.item_id WHERE i.seller_id = u.id AND r.status = 'UPHELD') AS "upheldReports",
             ua.object_key AS "avatarObjectKey",
             u.banned_reason AS "bannedReason"
      FROM users u
      LEFT JOIN user_avatars ua ON ua.user_id = u.id AND ua.purge_status = 'NONE'
      WHERE u.id = ${userId}
    `.execute(db);
    return res.rows[0] ?? null;
  }
}
