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

function createHarness() {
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

  const service = new ItemsService(
    db,
    { IMG_PUBLIC_BASE: 'http://img.localhost:3902' } as Config,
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
    {} as ReportsRepository,
    {} as ViewsRepository,
    {} as StorageAdapter,
    {} as ImagesService,
    {} as PurgeService,
    { consumeSlots: vi.fn() } as unknown as UploadsService,
  );

  return {
    tx,
    service,
    updateFieldsCalls,
    replaceTagsCalls,
    logCalls,
    outboxCalls,
  };
}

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
