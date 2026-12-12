import type { Db, Tx } from '@chula-marketplace/db';
import type { AckedPolicyVersions } from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';

type Executor = Db | Tx;

export interface InsertPolicyAcksInput {
  userId: string;
  tosVersion: string;
  privacyVersion: string;
  ipAddress: string | null;
}

export interface InsertContactVisibilityAckInput {
  userId: string;
  itemId: string;
  privacyVersion: string;
  ipAddress: string | null;
}

export interface ConsentExportRow {
  consentType: string;
  recordType: string;
  policyVersion: string;
  itemId: string | null;
  granted: boolean;
  createdAt: Date;
}

@Injectable()
export class ConsentsRepository {
  async findLatestPolicyVersions(db: Executor, userId: string): Promise<AckedPolicyVersions> {
    const rows = await db
      .selectFrom('user_consents')
      .select(['consent_type as consentType', 'policy_version as policyVersion'])
      .where('user_id', '=', userId)
      .where('granted', '=', true)
      .where('consent_type', 'in', ['TOS_ACK', 'PRIVACY_NOTICE_ACK'])
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .execute();

    let tos: string | null = null;
    let privacy: string | null = null;
    for (const row of rows) {
      if (row.consentType === 'TOS_ACK' && tos === null) tos = row.policyVersion;
      if (row.consentType === 'PRIVACY_NOTICE_ACK' && privacy === null) privacy = row.policyVersion;
      if (tos !== null && privacy !== null) break;
    }
    return { tos, privacy };
  }

  async insertPolicyAcks(tx: Tx, input: InsertPolicyAcksInput): Promise<void> {
    await tx
      .insertInto('user_consents')
      .values([
        {
          user_id: input.userId,
          item_id: null,
          policy_version: input.tosVersion,
          record_type: 'ACKNOWLEDGEMENT',
          consent_type: 'TOS_ACK',
          granted: true,
          ip_address: input.ipAddress,
        },
        {
          user_id: input.userId,
          item_id: null,
          policy_version: input.privacyVersion,
          record_type: 'ACKNOWLEDGEMENT',
          consent_type: 'PRIVACY_NOTICE_ACK',
          granted: true,
          ip_address: input.ipAddress,
        },
      ])
      .execute();
  }

  async insertContactVisibilityAck(tx: Tx, input: InsertContactVisibilityAckInput): Promise<void> {
    await tx
      .insertInto('user_consents')
      .values({
        user_id: input.userId,
        item_id: input.itemId,
        policy_version: input.privacyVersion,
        record_type: 'ACKNOWLEDGEMENT',
        consent_type: 'CONTACT_VISIBILITY_ACK',
        granted: true,
        ip_address: input.ipAddress,
      })
      .execute();
  }

  async listByUserForExport(db: Executor, userId: string): Promise<ConsentExportRow[]> {
    return db
      .selectFrom('user_consents')
      .select([
        'consent_type as consentType',
        'record_type as recordType',
        'policy_version as policyVersion',
        'item_id as itemId',
        'granted',
        'created_at as createdAt',
      ])
      .where('user_id', '=', userId)
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .execute();
  }

  async nullIpAddressesForUser(tx: Tx, userId: string): Promise<void> {
    await tx
      .updateTable('user_consents')
      .set({ ip_address: null })
      .where('user_id', '=', userId)
      .execute();
  }
}
