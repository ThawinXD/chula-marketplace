import type { Db } from '@chula-marketplace/db';
import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '../common/request-context.ts';
import type { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import type { ImagesRepository } from '../data/repositories/images.repository.ts';
import type { ItemsRepository } from '../data/repositories/items.repository.ts';
import type { NotificationsRepository } from '../data/repositories/notifications.repository.ts';
import type { OutboxRepository } from '../data/repositories/outbox.repository.ts';
import type { ReportsRepository } from '../data/repositories/reports.repository.ts';
import type { TakedownRow, TakedownsRepository } from '../data/repositories/takedowns.repository.ts';
import type { PurgeService } from './purge.service.ts';
import { TakedownsService } from './takedowns.service.ts';

const ctx: RequestContext = {
  requestId: 'req-takedown-test',
  actor: {
    userId: 'admin-1',
    role: 'ADMIN',
    sessionId: 'sess-admin',
    sessionCreatedAt: new Date(),
    isChulaVerified: true,
    userCreatedAt: new Date(),
  },
  client: { ip: '203.0.113.10', ua: null, country: 'TH' },
};

const decided: TakedownRow = {
  id: 'td-1',
  code: 'TD-0001',
  receivedAt: new Date('2026-12-10T03:00:00Z'),
  channel: 'EMAIL',
  requester: 'RIGHTS_HOLDER',
  grounds: 'IP_INFRINGEMENT',
  reference: 'REF-1',
  itemId: 'item-1',
  itemTitle: 'สินค้าโดนแจ้งลิขสิทธิ์',
  status: 'REMOVED',
  rejectReason: null,
  recordedBy: 'admin-1',
  decidedBy: 'admin-1',
  decidedAt: new Date('2026-12-11T03:00:00Z'),
  createdAt: new Date('2026-12-10T03:00:00Z'),
};

function makeHarness(itemStatus: string | null) {
  const tx = { kind: 'tx' };
  const db = {
    transaction: () => ({ execute: async <T>(cb: (t: unknown) => Promise<T>) => cb(tx) }),
  } as unknown as Db;
  const enqueue = vi.fn(async () => undefined);
  const insertForItems = vi.fn(async () => undefined);
  const service = new TakedownsService(
    db,
    {
      findForUpdate: vi.fn(async () => ({ ...decided, status: 'PENDING', decidedBy: null, decidedAt: null })),
      markRemoved: vi.fn(async () => decided),
      markRejected: vi.fn(async () => ({ ...decided, status: 'REJECTED', rejectReason: 'NOT_UNLAWFUL' })),
    } as unknown as TakedownsRepository,
    {
      findForUpdate: vi.fn(async () =>
        itemStatus
          ? { id: 'item-1', sellerId: 'seller-1', status: itemStatus, expiresAt: new Date(), legalHold: false }
          : null,
      ),
      removeByAdmin: vi.fn(async () => undefined),
    } as unknown as ItemsRepository,
    { markPendingByItemId: vi.fn(async () => undefined) } as unknown as ImagesRepository,
    { resolveOpenForItem: vi.fn(async () => undefined) } as unknown as ReportsRepository,
    { enqueue } as unknown as OutboxRepository,
    { insert: vi.fn(async () => undefined) } as unknown as AccessLogsRepository,
    { purgeItemNow: vi.fn(async () => undefined) } as unknown as PurgeService,
    { insertForItems } as unknown as NotificationsRepository,
  );
  return { service, tx, enqueue, insertForItems };
}

describe('TakedownsService.decide listing-removed email', () => {
  it('queues EMAIL_LISTING_REMOVED in the decision transaction when it removes a listing', async () => {
    const { service, tx, enqueue, insertForItems } = makeHarness('ACTIVE');
    await service.decide(ctx, 'td-1', { decision: 'REMOVE' });
    expect(enqueue).toHaveBeenCalledWith(tx, 'SEARCH_SYNC', { itemId: 'item-1' });
    expect(enqueue).toHaveBeenCalledWith(tx, 'EMAIL_LISTING_REMOVED', { itemId: 'item-1' });
    expect(insertForItems).toHaveBeenCalledWith(tx, 'LISTING_REMOVED', ['item-1']);
  });

  it('queues nothing when the listing had already ended', async () => {
    const { service, enqueue, insertForItems } = makeHarness('SOLD');
    await service.decide(ctx, 'td-1', { decision: 'REMOVE' });
    expect(enqueue).not.toHaveBeenCalled();
    expect(insertForItems).not.toHaveBeenCalled();
  });

  it('queues nothing when the request is rejected', async () => {
    const { service, enqueue, insertForItems } = makeHarness('ACTIVE');
    await service.decide(ctx, 'td-1', { decision: 'REJECT', rejectReason: 'NOT_UNLAWFUL' });
    expect(enqueue).not.toHaveBeenCalled();
    expect(insertForItems).not.toHaveBeenCalled();
  });
});
