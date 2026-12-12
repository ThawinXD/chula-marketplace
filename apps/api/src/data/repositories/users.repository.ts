import type { Db, Tx } from '@chula-marketplace/db';
import type { ContactLinks, UserRole, UserStatus } from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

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
}

export interface UserProfileRow {
  id: string;
  role: UserRole;
  publicName: string | null;
  customName: string | null;
  avatarObjectKey: string | null;
  defaultDormBuildingId: number | null;
  defaultContactLinks: ContactLinks | null;
  isChulaVerified: boolean;
}

@Injectable()
export class UsersRepository {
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
      ])
      .executeTakeFirstOrThrow();

    return row;
  }

  async findGoogleIdById(db: Executor, userId: string): Promise<string | null> {
    const row = await db
      .selectFrom('users')
      .select('google_id as googleId')
      .where('id', '=', userId)
      .executeTakeFirst();
    return row?.googleId ?? null;
  }

  async lockForUpdate(tx: Tx, userId: string): Promise<boolean> {
    const row = await tx
      .selectFrom('users')
      .select('id')
      .where('id', '=', userId)
      .forUpdate()
      .executeTakeFirst();
    return row !== undefined;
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
        'u.public_name as publicName',
        'u.custom_name as customName',
        'ua.object_key as avatarObjectKey',
        'u.default_dorm_building_id as defaultDormBuildingId',
        'u.default_contact_links as defaultContactLinks',
        'u.is_chula_verified as isChulaVerified',
      ])
      .where('u.id', '=', userId)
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
}
