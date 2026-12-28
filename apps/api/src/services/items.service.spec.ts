import type { Db } from '@chula-marketplace/db';
import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../common/config.ts';
import type { ViewDeduplicator } from '../common/limiters.ts';
import { createPinoLogger } from '../common/logger.ts';
import type { RequestContext } from '../common/request-context.ts';
import type { StorageAdapter } from '../data/adapters/storage.adapter.ts';
import type { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import type { ConsentsRepository } from '../data/repositories/consents.repository.ts';
import type { ImagesRepository } from '../data/repositories/images.repository.ts';
import type {
  ItemsRepository,
  UpdateItemFieldsInput,
} from '../data/repositories/items.repository.ts';
import type { MetaRepository } from '../data/repositories/meta.repository.ts';
import type { OutboxRepository } from '../data/repositories/outbox.repository.ts';
import type { ReportsRepository } from '../data/repositories/reports.repository.ts';
import type { SalesHistoryRepository } from '../data/repositories/sales-history.repository.ts';
import type { TagsRepository } from '../data/repositories/tags.repository.ts';
import type { UsersRepository } from '../data/repositories/users.repository.ts';
import type { ViewsRepository } from '../data/repositories/views.repository.ts';
import type { ImagesService } from './images.service.ts';
import { ItemsService } from './items.service.ts';
import type { PurgeService } from './purge.service.ts';
import type { UploadsService } from './uploads.service.ts';

function makeContext(): RequestContext {
  return {
    requestId: 'req-edit-test',
    actor: {
      userId: 'seller-1',
      role: 'USER',
      sessionId: 'sess-1',
      sessionCreatedAt: new Date(),
      isChulaVerified: true,
      userCreatedAt: new Date(),
    },
    client: { ip: '203.0.113.20', ua: null, country: 'TH' },
  };
}

function createHarness(photoLimits: { min: number; max: number } = { min: 1, max: 3 }) {
  const tx = { kind: 'tx' };
  const now = new Date();
  const future = new Date(now.getTime() + 7 * 86_400_000);

  const updateFieldsCalls: Array<{
    tx: unknown;
    itemId: string;
    fields: UpdateItemFieldsInput;
  }> = [];
  const replaceTagsCalls: Array<{
    tx: unknown;
    itemId: string;
    tags: readonly string[];
  }> = [];
  const logCalls: Array<{ eventType: string; metadata: unknown }> = [];
  const outboxCalls: Array<{ topic: string; payload: unknown }> = [];

  const db = {
    transaction: () => ({
      execute: async <T>(fn: (txArg: unknown) => Promise<T>): Promise<T> =>
        fn(tx),
    }),
  } as unknown as Db;

  const itemsRepo = {
    findOwnedForUpdate: vi.fn(async () => ({
      id: 'item-1',
      sellerId: 'seller-1',
      status: 'ACTIVE' as const,
      expiresAt: future,
      legalHold: false,
    })),
    updateFields: vi.fn(
      async (txArg: unknown, itemId: string, fields: UpdateItemFieldsInput) => {
        updateFieldsCalls.push({ tx: txArg, itemId, fields });
      },
    ),
    end: vi.fn(async () => undefined),
    findOwnedById: vi.fn(async () => ({
      id: 'item-1',
      title: 'Desk Lamp',
      description: 'Good condition',
      priceThb: 250,
      categoryId: 2,
      dormBuildingId: 1,
      publishedAt: now,
      expiresAt: future,
      sellerVerified: true,
      sellerName: 'Seller',
      sellerAvatarObjectKey: null,
      status: 'ACTIVE' as const,
      contactLinks: { line: 'seller_id' },
      renewCount: 0,
      endedAt: null,
      removalReason: null,
    })),
  } as unknown as ItemsRepository;

  const imagesRepo = {
    listLiveByItemId: vi.fn(async () => [
      {
        id: 'img-1',
        itemId: 'item-1',
        objectKey: 'items/item-1/img-1-full.webp',
        thumbKey: 'items/item-1/img-1-thumb.webp',
        width: 800,
        height: 600,
        displayOrder: 1,
      },
      {
        id: 'img-2',
        itemId: 'item-1',
        objectKey: 'items/item-1/img-2-full.webp',
        thumbKey: 'items/item-1/img-2-thumb.webp',
        width: 800,
        height: 600,
        displayOrder: 2,
      },
    ]),
    updateDisplayOrder: vi.fn(async () => undefined),
    insertMany: vi.fn(async () => undefined),
    markPendingByIds: vi.fn(async () => undefined),
    markPendingByItemId: vi.fn(async () => undefined),
  } as unknown as ImagesRepository;

  const tagsRepo = {
    replaceForItem: vi.fn(
      async (txArg: unknown, itemId: string, tags: readonly string[]) => {
        replaceTagsCalls.push({ tx: txArg, itemId, tags });
      },
    ),
    listNamesByItemId: vi.fn(async () => ['desk']),
  } as unknown as TagsRepository;

  const accessLogsRepo = {
    insert: vi.fn(
      async (
        _txArg: unknown,
        _ctx: unknown,
        eventType: string,
        opts: { metadata?: unknown } = {},
      ) => {
        logCalls.push({ eventType, metadata: opts.metadata });
      },
    ),
  } as unknown as AccessLogsRepository;

  const outboxRepo = {
    enqueue: vi.fn(async (_txArg: unknown, topic: string, payload: unknown) => {
      outboxCalls.push({ topic, payload });
    }),
  } as unknown as OutboxRepository;

  const reportsRepo = {
    resolveOpenForItem: vi.fn(async () => undefined),
  } as unknown as ReportsRepository;

  const purgeService = {
    purgeItemNow: vi.fn(async () => undefined),
  } as unknown as PurgeService;

  const salesRepo = {
    recordSold: vi.fn(async () => undefined),
    listBySeller: vi.fn(async () => [
      { id: 'item-9', title: 'พัดลมตั้งพื้น 16 นิ้ว', priceThb: 350, soldAt: new Date('2026-12-13T05:00:00Z') },
    ]),
    deleteOwned: vi.fn(async (_db: unknown, id: string) => id === 'item-9'),
  };

  const service = new ItemsService(
    db,
    {
      IMG_PUBLIC_BASE: 'http://img.localhost:3902',
      IMAGES_PER_LISTING_MIN: photoLimits.min,
      IMAGES_PER_LISTING_MAX: photoLimits.max,
    } as Config,
    {} as ViewDeduplicator,
    createPinoLogger('silent', 'test'),
    {} as UsersRepository,
    itemsRepo,
    imagesRepo,
    tagsRepo,
    {} as MetaRepository,
    {} as ConsentsRepository,
    accessLogsRepo,
    outboxRepo,
    reportsRepo,
    {} as ViewsRepository,
    {} as StorageAdapter,
    {} as ImagesService,
    purgeService,
    { consumeSlots: vi.fn() } as unknown as UploadsService,
    salesRepo as unknown as SalesHistoryRepository,
  );

  return {
    tx,
    service,
    updateFieldsCalls,
    replaceTagsCalls,
    logCalls,
    outboxCalls,
    salesRepo,
  };
}

describe('ItemsService.end and the sales history', () => {
  it('records a sale in the same transaction when a listing is marked sold', async () => {
    const { tx, service, salesRepo, logCalls } = createHarness();

    await service.end(makeContext(), 'item-1', 'SOLD');

    expect(salesRepo.recordSold).toHaveBeenCalledWith(tx, 'item-1');
    expect(logCalls.map((c) => c.eventType)).toEqual(['LISTING_SOLD']);
  });

  it('records nothing when a listing is removed', async () => {
    const { service, salesRepo } = createHarness();

    await service.end(makeContext(), 'item-1', 'REMOVED');

    expect(salesRepo.recordSold).not.toHaveBeenCalled();
  });

  it('lists the seller’s own sales with only title, price and sold date', async () => {
    const { service, salesRepo } = createHarness();

    await expect(service.listMySales(makeContext())).resolves.toEqual({
      sales: [{ id: 'item-9', title: 'พัดลมตั้งพื้น 16 นิ้ว', priceThb: 350, soldAt: '2026-12-13T05:00:00.000Z' }],
    });
    expect(salesRepo.listBySeller).toHaveBeenCalledWith(expect.anything(), 'seller-1');
  });

  it('deletes only the seller’s own entry, and says NOT_FOUND otherwise', async () => {
    const { service, salesRepo } = createHarness();

    await service.deleteMySale(makeContext(), 'item-9');
    expect(salesRepo.deleteOwned).toHaveBeenCalledWith(expect.anything(), 'item-9', 'seller-1');
    await expect(service.deleteMySale(makeContext(), 'someone-elses')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('ItemsService.edit', () => {
  it('calls itemsRepo.updateFields (bumping updated_at) on image-only edits', async () => {
    const { tx, service, updateFieldsCalls, logCalls, outboxCalls } =
      createHarness();

    await service.edit(makeContext(), 'item-1', {
      images: [{ imageId: 'img-2' }, { imageId: 'img-1' }],
    });

    expect(updateFieldsCalls).toEqual([{ tx, itemId: 'item-1', fields: {} }]);
    expect(logCalls).toEqual([
      { eventType: 'LISTING_UPDATED', metadata: { fields: ['images'] } },
    ]);
    expect(outboxCalls).toEqual([
      { topic: 'SEARCH_SYNC', payload: { itemId: 'item-1' } },
    ]);
  });

  it('calls itemsRepo.updateFields (bumping updated_at) on tag-only edits', async () => {
    const {
      tx,
      service,
      updateFieldsCalls,
      replaceTagsCalls,
      logCalls,
      outboxCalls,
    } = createHarness();

    await service.edit(makeContext(), 'item-1', {
      tags: ['#Lamp', 'Desk'],
    });

    expect(replaceTagsCalls).toEqual([
      { tx, itemId: 'item-1', tags: ['lamp', 'desk'] },
    ]);
    expect(updateFieldsCalls).toEqual([{ tx, itemId: 'item-1', fields: {} }]);
    expect(logCalls).toEqual([
      { eventType: 'LISTING_UPDATED', metadata: { fields: ['tags'] } },
    ]);
    expect(outboxCalls).toEqual([
      { topic: 'SEARCH_SYNC', payload: { itemId: 'item-1' } },
    ]);
  });

  it('passes scalar fields alongside tag edits in a single updateFields call', async () => {
    const { tx, service, updateFieldsCalls, replaceTagsCalls } =
      createHarness();

    await service.edit(makeContext(), 'item-1', {
      title: 'Updated Lamp',
      tags: ['lamp'],
    });

    expect(replaceTagsCalls).toEqual([
      { tx, itemId: 'item-1', tags: ['lamp'] },
    ]);
    expect(updateFieldsCalls).toEqual([
      { tx, itemId: 'item-1', fields: { title: 'Updated Lamp' } },
    ]);
  });
});

describe('ItemsService photos per listing', () => {
  const uploadIds = (n: number) =>
    Array.from({ length: n }, (_, i) => `00000000-0000-4000-8000-00000000000${i}`);

  it('refuses to publish more photos than IMAGES_PER_LISTING_MAX allows', async () => {
    const { service } = createHarness({ min: 1, max: 3 });
    await expect(
      service.publish(makeContext(), {
        title: 'Desk Lamp',
        description: '',
        priceThb: 100,
        categoryId: 1,
        dormBuildingId: null,
        tags: [],
        contactLinks: { line: 'seller_id' },
        uploadIds: uploadIds(4),
        contactVisibilityAck: true,
      }),
    ).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      details: { fields: { uploadIds: 'IMAGE_COUNT' }, min: 1, max: 3 },
    });
  });

  it('refuses to publish fewer photos than IMAGES_PER_LISTING_MIN asks for', async () => {
    const { service } = createHarness({ min: 2, max: 5 });
    await expect(
      service.publish(makeContext(), {
        title: 'Desk Lamp',
        description: '',
        priceThb: 100,
        categoryId: 1,
        dormBuildingId: null,
        tags: [],
        contactLinks: { line: 'seller_id' },
        uploadIds: uploadIds(1),
        contactVisibilityAck: true,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', details: { min: 2, max: 5 } });
  });

  it('lets an edit keep the two photos a listing has after the maximum drops to 1', async () => {
    const { service } = createHarness({ min: 1, max: 1 });
    await expect(
      service.edit(makeContext(), 'item-1', { images: [{ imageId: 'img-2' }, { imageId: 'img-1' }] }),
    ).resolves.toBeDefined();
  });

  it('refuses an edit that adds a photo beyond both the maximum and the current count', async () => {
    const { service } = createHarness({ min: 1, max: 2 });
    await expect(
      service.edit(makeContext(), 'item-1', {
        images: [{ imageId: 'img-1' }, { imageId: 'img-2' }, { uploadId: uploadIds(1)[0]! }],
      }),
    ).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      details: { fields: { images: 'IMAGE_COUNT' }, min: 1, max: 2 },
    });
  });
});
