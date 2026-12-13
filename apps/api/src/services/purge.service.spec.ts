import type { Db } from '@chula-marketplace/db';
import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../common/config.ts';
import { createPinoLogger } from '../common/logger.ts';
import type { CloudflareAdapter } from '../data/adapters/cloudflare.adapter.ts';
import type { StorageAdapter } from '../data/adapters/storage.adapter.ts';
import type { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import type { AvatarsRepository } from '../data/repositories/avatars.repository.ts';
import type { ImagesRepository } from '../data/repositories/images.repository.ts';
import { PurgeService } from './purge.service.ts';

describe('PurgeService', () => {
  it('runs storage and CDN purges outside open DB transactions across claim and finalize txs', async () => {
    let txCount = 0;
    let inTx = false;
    let s3InTx: boolean | null = null;
    let cfInTx: boolean | null = null;
    const purgedIds: string[] = [];

    const db = {
      transaction: () => ({
        execute: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
          txCount += 1;
          inTx = true;
          try {
            return await fn({ txIndex: txCount });
          } finally {
            inTx = false;
          }
        },
      }),
    } as unknown as Db;

    const imagesRepo = {
      claimPendingForPurge: async () => {
        expect(inTx).toBe(true);
        return [
          {
            id: 'img-1',
            itemId: 'item-1',
            objectKey: 'items/item-1/img-1-full.webp',
            thumbKey: 'items/item-1/img-1-thumb.webp',
            purgeAttempts: 0,
            itemStatus: 'SOLD' as const,
          },
        ];
      },
      findHeldItemIds: async () => new Set<string>(),
      resetPendingSchedule: async () => undefined,
      markPurged: async (_tx: unknown, id: string) => {
        expect(inTx).toBe(true);
        purgedIds.push(id);
        return true;
      },
      recordPurgeFailure: async () => {
        throw new Error('unexpected failure');
      },
    } as unknown as ImagesRepository;

    const avatarsRepo = {
      claimPendingForPurge: async () => [],
    } as unknown as AvatarsRepository;

    const accessLogsRepo = {
      insert: async () => undefined,
    } as unknown as AccessLogsRepository;

    const storage = {
      deleteMany: async () => {
        s3InTx = inTx;
        return [];
      },
    } as unknown as StorageAdapter;

    const cloudflare = {
      purgeUrls: async () => {
        cfInTx = inTx;
      },
    } as unknown as CloudflareAdapter;

    const service = new PurgeService(
      db,
      { IMG_PUBLIC_BASE: 'http://img.localhost:3902' } as Config,
      createPinoLogger('silent', 'test'),
      imagesRepo,
      avatarsRepo,
      accessLogsRepo,
      storage,
      cloudflare,
    );

    const res = await service.processBatch();
    expect(res).toEqual({ images: 1, avatars: 0 });
    expect(s3InTx).toBe(false);
    expect(cfInTx).toBe(false);
    expect(purgedIds).toEqual(['img-1']);
    expect(txCount).toBe(3); // claim images + finalize images + claim avatars (empty)
  });

  it('skips S3/CDN deletion and resets schedule when an item acquires legal_hold after claim', async () => {
    const deleteMany = vi.fn(async () => []);
    const purgeUrls = vi.fn(async () => undefined);
    const markPurged = vi.fn(async () => true);
    const resetPendingSchedule = vi.fn(async () => undefined);
    const insertLog = vi.fn(async () => undefined);

    const db = {
      transaction: () => ({
        execute: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> =>
          fn({}),
      }),
    } as unknown as Db;

    const imagesRepo = {
      claimPendingForPurge: async () => [
        {
          id: 'img-held',
          itemId: 'item-held',
          objectKey: 'items/item-held/img-held-full.webp',
          thumbKey: 'items/item-held/img-held-thumb.webp',
          purgeAttempts: 0,
          itemStatus: 'REMOVED_BY_ADMIN' as const,
        },
        {
          id: 'img-live',
          itemId: 'item-live',
          objectKey: 'items/item-live/img-live-full.webp',
          thumbKey: 'items/item-live/img-live-thumb.webp',
          purgeAttempts: 0,
          itemStatus: 'SOLD' as const,
        },
      ],
      findHeldItemIds: async () => new Set(['item-held']),
      resetPendingSchedule,
      markPurged,
      recordPurgeFailure: async () => undefined,
    } as unknown as ImagesRepository;

    const service = new PurgeService(
      db,
      { IMG_PUBLIC_BASE: 'http://img.localhost:3902' } as Config,
      createPinoLogger('silent', 'test'),
      imagesRepo,
      { claimPendingForPurge: async () => [] } as unknown as AvatarsRepository,
      { insert: insertLog } as unknown as AccessLogsRepository,
      { deleteMany } as unknown as StorageAdapter,
      { purgeUrls } as unknown as CloudflareAdapter,
    );

    const res = await service.processBatch();
    expect(res).toEqual({ images: 1, avatars: 0 });
    expect(deleteMany).toHaveBeenCalledWith('images', [
      'items/item-live/img-live-full.webp',
      'items/item-live/img-live-thumb.webp',
    ]);
    expect(purgeUrls).toHaveBeenCalledWith([
      'http://img.localhost:3902/items/item-live/img-live-full.webp',
      'http://img.localhost:3902/items/item-live/img-live-thumb.webp',
    ]);
    expect(resetPendingSchedule).toHaveBeenCalledWith({}, ['img-held']);
    expect(markPurged).toHaveBeenCalledTimes(1);
    expect(markPurged).toHaveBeenCalledWith({}, 'img-live');
    expect(insertLog).toHaveBeenCalledTimes(1);
  });

  it('omits IMAGES_PURGED log when markPurged returns false due to a concurrent legal hold', async () => {
    const insertLog = vi.fn(async () => undefined);

    const db = {
      transaction: () => ({
        execute: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> =>
          fn({}),
      }),
    } as unknown as Db;

    const imagesRepo = {
      claimPendingForPurge: async () => [
        {
          id: 'img-race',
          itemId: 'item-race',
          objectKey: 'items/item-race/img-race-full.webp',
          thumbKey: 'items/item-race/img-race-thumb.webp',
          purgeAttempts: 0,
          itemStatus: 'SOLD' as const,
        },
      ],
      findHeldItemIds: async () => new Set<string>(),
      resetPendingSchedule: async () => undefined,
      markPurged: async () => false,
      recordPurgeFailure: async () => undefined,
    } as unknown as ImagesRepository;

    const service = new PurgeService(
      db,
      { IMG_PUBLIC_BASE: 'http://img.localhost:3902' } as Config,
      createPinoLogger('silent', 'test'),
      imagesRepo,
      { claimPendingForPurge: async () => [] } as unknown as AvatarsRepository,
      { insert: insertLog } as unknown as AccessLogsRepository,
      { deleteMany: async () => [] } as unknown as StorageAdapter,
      { purgeUrls: async () => undefined } as unknown as CloudflareAdapter,
    );

    const res = await service.processBatch();
    expect(res).toEqual({ images: 1, avatars: 0 });
    expect(insertLog).not.toHaveBeenCalled();
  });

  it('serializes withItemLock with processBatch so an overlapping legal hold prevents S3 deletion', async () => {
    let held = false;
    let releaseClaim!: () => void;
    const claimGate = new Promise<void>((resolve) => {
      releaseClaim = resolve;
    });
    const deleteMany = vi.fn(async () => []);

    const db = {
      transaction: () => ({
        execute: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> =>
          fn({}),
      }),
    } as unknown as Db;

    const imagesRepo = {
      claimPendingForPurge: async () => {
        await claimGate;
        return [
          {
            id: 'img-1',
            itemId: 'item-1',
            objectKey: 'items/item-1/img-1-full.webp',
            thumbKey: 'items/item-1/img-1-thumb.webp',
            purgeAttempts: 0,
            itemStatus: 'SOLD' as const,
          },
        ];
      },
      findHeldItemIds: async () =>
        held ? new Set(['item-1']) : new Set<string>(),
      resetPendingSchedule: vi.fn(async () => undefined),
      markPurged: vi.fn(async () => true),
      recordPurgeFailure: vi.fn(async () => undefined),
    } as unknown as ImagesRepository;

    const service = new PurgeService(
      db,
      { IMG_PUBLIC_BASE: 'http://img.localhost:3902' } as Config,
      createPinoLogger('silent', 'test'),
      imagesRepo,
      { claimPendingForPurge: async () => [] } as unknown as AvatarsRepository,
      { insert: async () => undefined } as unknown as AccessLogsRepository,
      { deleteMany } as unknown as StorageAdapter,
      { purgeUrls: async () => undefined } as unknown as CloudflareAdapter,
    );

    const purgePromise = service.processBatch();
    const holdPromise = service.withItemLock('item-1', async () => {
      held = true;
    });
    await holdPromise;
    releaseClaim();

    expect(await purgePromise).toEqual({ images: 0, avatars: 0 });
    expect(deleteMany).not.toHaveBeenCalled();
  });
});
