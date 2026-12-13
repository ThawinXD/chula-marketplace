import type { Db, Tx } from '@chula-marketplace/db';
import type {
  TakedownChannel,
  TakedownGrounds,
  TakedownRejectReason,
  TakedownRequester,
  TakedownStatus,
} from '@chula-marketplace/shared';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

type Executor = Db | Tx;

export interface TakedownRow {
  id: string;
  code: string;
  receivedAt: Date;
  channel: TakedownChannel;
  requester: TakedownRequester;
  grounds: TakedownGrounds;
  reference: string;
  itemId: string;
  itemTitle: string;
  status: TakedownStatus;
  rejectReason: TakedownRejectReason | null;
  recordedBy: string;
  decidedBy: string | null;
  decidedAt: Date | null;
  createdAt: Date;
}

export interface InsertTakedownInput {
  itemId: string;
  itemTitle: string;
  receivedAt: Date;
  channel: TakedownChannel;
  requester: TakedownRequester;
  grounds: TakedownGrounds;
  reference: string;
  recordedBy: string;
}

const TAKEDOWN_COLUMNS = [
  'id',
  'code',
  'received_at as receivedAt',
  'channel',
  'requester',
  'grounds',
  'reference',
  'item_id as itemId',
  'item_title as itemTitle',
  'status',
  'reject_reason as rejectReason',
  'recorded_by as recordedBy',
  'decided_by as decidedBy',
  'decided_at as decidedAt',
  'created_at as createdAt',
] as const;

@Injectable()
export class TakedownsRepository {
  async listByStatus(db: Executor, status: 'PENDING' | 'DECIDED'): Promise<TakedownRow[]> {
    const query = db.selectFrom('takedown_requests').select([...TAKEDOWN_COLUMNS]);
    if (status === 'PENDING') {
      return query.where('status', '=', 'PENDING').orderBy('received_at', 'asc').limit(100).execute();
    }
    return query
      .where('status', 'in', ['REMOVED', 'REJECTED'])
      .orderBy('decided_at', 'desc')
      .limit(100)
      .execute();
  }

  async insert(tx: Tx, input: InsertTakedownInput): Promise<TakedownRow> {
    return tx
      .insertInto('takedown_requests')
      .values({
        item_id: input.itemId,
        item_title: input.itemTitle,
        received_at: input.receivedAt,
        channel: input.channel,
        requester: input.requester,
        grounds: input.grounds,
        reference: input.reference,
        recorded_by: input.recordedBy,
      })
      .returning([...TAKEDOWN_COLUMNS])
      .executeTakeFirstOrThrow();
  }

  async findForUpdate(tx: Tx, id: string): Promise<TakedownRow | null> {
    const row = await tx
      .selectFrom('takedown_requests')
      .select([...TAKEDOWN_COLUMNS])
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    return row ?? null;
  }

  async markRemoved(tx: Tx, id: string, adminId: string): Promise<TakedownRow> {
    return tx
      .updateTable('takedown_requests')
      .set({
        status: 'REMOVED',
        decided_by: adminId,
        decided_at: sql`NOW()`,
      })
      .where('id', '=', id)
      .returning([...TAKEDOWN_COLUMNS])
      .executeTakeFirstOrThrow();
  }

  async markRejected(
    tx: Tx,
    id: string,
    adminId: string,
    rejectReason: TakedownRejectReason,
  ): Promise<TakedownRow> {
    return tx
      .updateTable('takedown_requests')
      .set({
        status: 'REJECTED',
        reject_reason: rejectReason,
        decided_by: adminId,
        decided_at: sql`NOW()`,
      })
      .where('id', '=', id)
      .returning([...TAKEDOWN_COLUMNS])
      .executeTakeFirstOrThrow();
  }
}
