import type { Db } from '@chula-marketplace/db';
import type { UserRole, UserStatus } from '@chula-marketplace/shared';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../common/app-error.ts';
import type { Config } from '../common/config.ts';
import type { RequestContext } from '../common/request-context.ts';
import type { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import type { AvatarsRepository } from '../data/repositories/avatars.repository.ts';
import type { ImagesRepository } from '../data/repositories/images.repository.ts';
import type { ItemsRepository } from '../data/repositories/items.repository.ts';
import type { NotificationsRepository } from '../data/repositories/notifications.repository.ts';
import type { OutboxRepository } from '../data/repositories/outbox.repository.ts';
import type { ReportsRepository } from '../data/repositories/reports.repository.ts';
import type { SessionsRepository } from '../data/repositories/sessions.repository.ts';
import type { TagsRepository } from '../data/repositories/tags.repository.ts';
import type { UsersRepository } from '../data/repositories/users.repository.ts';
import { ModerationService } from './moderation.service.ts';
import type { PurgeService } from './purge.service.ts';

function adminContext(userId = 'admin-1'): RequestContext {
  return {
    requestId: 'req-mod-test',
    actor: {
      userId,
      role: 'ADMIN',
      sessionId: 'sess-admin',
      sessionCreatedAt: new Date(),
      isChulaVerified: true,
      userCreatedAt: new Date(),
    },
    client: { ip: '203.0.113.10', ua: null, country: 'TH' },
  };
}

function makeHarness(target: { id: string; role: UserRole; status: UserStatus } | null) {
  const tx = { kind: 'tx' };
  const transactionExecute = vi.fn(async (cb: (t: unknown) => Promise<unknown>) => cb(tx));
  const db = { transaction: () => ({ execute: transactionExecute }) } as unknown as Db;

  const banUserSpy = vi.fn();
  const findForUpdateWithStatus = vi.fn().mockResolvedValue(target);
  const usersRepo = { findForUpdateWithStatus, banUser: banUserSpy } as unknown as UsersRepository;

  const service = new ModerationService(
    db,
    { IMG_PUBLIC_BASE: 'http://img.localhost:3902' } as Config,
    {} as ItemsRepository,
    {} as ImagesRepository,
    {} as TagsRepository,
    {} as ReportsRepository,
    usersRepo,
    {} as AvatarsRepository,
    { revokeAllForUser: vi.fn() } as unknown as SessionsRepository,
    {} as OutboxRepository,
    {} as AccessLogsRepository,
    {} as PurgeService,
    { insertForItems: vi.fn(async () => undefined) } as unknown as NotificationsRepository,
  );

  return { service, transactionExecute, banUserSpy };
}

describe('ModerationService.banUser', () => {
  it('rejects self-ban with INVALID_STATE before opening a transaction', async () => {
    const { service, transactionExecute } = makeHarness({
      id: 'admin-1',
      role: 'ADMIN',
      status: 'ACTIVE',
    });

    await expect(service.banUser(adminContext('admin-1'), 'admin-1', { reason: 'SCAM' })).rejects.toMatchObject(
      { code: 'INVALID_STATE' } satisfies Partial<AppError>,
    );
    expect(transactionExecute).not.toHaveBeenCalled();
  });

  it('rejects banning another ADMIN account with FORBIDDEN', async () => {
    const { service, banUserSpy } = makeHarness({
      id: 'admin-2',
      role: 'ADMIN',
      status: 'ACTIVE',
    });

    await expect(service.banUser(adminContext('admin-1'), 'admin-2', { reason: 'SCAM' })).rejects.toMatchObject(
      { code: 'FORBIDDEN' } satisfies Partial<AppError>,
    );
    expect(banUserSpy).not.toHaveBeenCalled();
  });

  it('rejects banning non-ACTIVE accounts with INVALID_STATE', async () => {
    const { service, banUserSpy } = makeHarness({
      id: 'user-1',
      role: 'USER',
      status: 'BANNED',
    });

    await expect(service.banUser(adminContext('admin-1'), 'user-1', { reason: 'SCAM' })).rejects.toMatchObject(
      { code: 'INVALID_STATE' } satisfies Partial<AppError>,
    );
    expect(banUserSpy).not.toHaveBeenCalled();
  });
});

/** A harness for the listing-removal paths, recording every outbox row queued and in which transaction. */
function makeRemovalHarness(item: { status: string; legalHold: boolean } | null) {
  const tx = { kind: 'tx' };
  const db = {
    transaction: () => ({ execute: vi.fn(async (cb: (t: unknown) => Promise<unknown>) => cb(tx)) }),
  } as unknown as Db;
  const enqueue = vi.fn(async () => undefined);
  const insertForItems = vi.fn(async () => undefined);
  const removeByAdmin = vi.fn(async () => undefined);
  const setLegalHold = vi.fn(async () => undefined);
  const markPendingByItemId = vi.fn(async () => undefined);
  const withItemLock = vi.fn(async (_itemId: string, fn: () => Promise<unknown>) => fn());
  const itemsRepo = {
    findForUpdate: vi.fn(async () => (item ? { id: 'item-1', sellerId: 'seller-1', expiresAt: new Date(), ...item } : null)),
    removeByAdmin,
    setLegalHold,
    removeActiveForBannedSeller: vi.fn(async () => [
      { id: 'item-1', legalHold: false },
      { id: 'item-2', legalHold: false },
    ]),
    holdAllForBannedSeller: vi.fn(async () => []),
  } as unknown as ItemsRepository;
  const usersRepo = {
    findForUpdateWithStatus: vi.fn(async () => ({ id: 'seller-1', role: 'USER', status: 'ACTIVE' })),
    banUser: vi.fn(async () => undefined),
  } as unknown as UsersRepository;

  const service = new ModerationService(
    db,
    { IMG_PUBLIC_BASE: 'http://img.localhost:3902' } as Config,
    itemsRepo,
    { markPendingByItemId } as unknown as ImagesRepository,
    {} as TagsRepository,
    {
      resolveOpenForItem: vi.fn(async () => undefined),
      resolveOpenForItems: vi.fn(async () => undefined),
    } as unknown as ReportsRepository,
    usersRepo,
    {} as AvatarsRepository,
    { revokeAllForUser: vi.fn(async () => undefined) } as unknown as SessionsRepository,
    { enqueue } as unknown as OutboxRepository,
    { insert: vi.fn(async () => undefined) } as unknown as AccessLogsRepository,
    { purgeItemNow: vi.fn(async () => undefined), withItemLock } as unknown as PurgeService,
    { insertForItems } as unknown as NotificationsRepository,
  );
  return { service, tx, enqueue, insertForItems, removeByAdmin, setLegalHold, markPendingByItemId, withItemLock };
}

describe('ModerationService listing-removed email', () => {
  it('queues EMAIL_LISTING_REMOVED in the removal transaction when an admin removes a listing', async () => {
    const { service, tx, enqueue, insertForItems, removeByAdmin } = makeRemovalHarness({ status: 'UNDER_REVIEW', legalHold: false });
    await service.removeItem(adminContext(), 'item-1', 'SCAM');
    expect(removeByAdmin).toHaveBeenCalledWith(tx, 'item-1', 'SCAM');
    expect(enqueue).toHaveBeenCalledWith(tx, 'EMAIL_LISTING_REMOVED', { itemId: 'item-1' });
    expect(enqueue).toHaveBeenCalledWith(tx, 'SEARCH_SYNC', { itemId: 'item-1' });
    expect(insertForItems).toHaveBeenCalledWith(tx, 'LISTING_REMOVED', ['item-1']);
  });

  it('sets legal hold atomically before removing and skips image purge when legalHold=true', async () => {
    const { service, tx, setLegalHold, removeByAdmin, markPendingByItemId, withItemLock } =
      makeRemovalHarness({ status: 'UNDER_REVIEW', legalHold: false });
    await service.removeItem(adminContext(), 'item-1', 'SCAM', { legalHold: true });
    expect(withItemLock).toHaveBeenCalledWith('item-1', expect.any(Function));
    expect(setLegalHold).toHaveBeenCalledWith(tx, 'item-1', 'SCAM_EVIDENCE');
    expect(removeByAdmin).toHaveBeenCalledWith(tx, 'item-1', 'SCAM');
    expect(markPendingByItemId).not.toHaveBeenCalled();
  });

  it('does not re-set legal hold or fail when item is already held and legalHold=true', async () => {
    const { service, setLegalHold, removeByAdmin, markPendingByItemId } =
      makeRemovalHarness({ status: 'ACTIVE', legalHold: true });
    await service.removeItem(adminContext(), 'item-1', 'SPAM', { legalHold: true });
    expect(setLegalHold).not.toHaveBeenCalled();
    expect(removeByAdmin).toHaveBeenCalled();
    expect(markPendingByItemId).not.toHaveBeenCalled();
  });

  it('queues nothing and sets no legal hold when the removal is refused', async () => {
    const { service, enqueue, insertForItems, setLegalHold } = makeRemovalHarness({ status: 'SOLD', legalHold: false });
    await expect(service.removeItem(adminContext(), 'item-1', 'SCAM', { legalHold: true })).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    expect(setLegalHold).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
    expect(insertForItems).not.toHaveBeenCalled();
  });

  it('queues no removal email for listings removed by banning the seller', async () => {
    const { service, enqueue, insertForItems } = makeRemovalHarness(null);
    await service.banUser(adminContext(), 'seller-1', { reason: 'SCAM' });
    expect(enqueue).toHaveBeenCalledWith(expect.anything(), 'SEARCH_SYNC', { itemId: 'item-1' });
    expect(enqueue).toHaveBeenCalledWith(expect.anything(), 'SEARCH_SYNC', { itemId: 'item-2' });
    expect(enqueue).not.toHaveBeenCalledWith(expect.anything(), 'EMAIL_LISTING_REMOVED', expect.anything());
    expect(insertForItems).not.toHaveBeenCalled();
  });
});
