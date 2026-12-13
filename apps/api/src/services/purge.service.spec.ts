import type { Db } from '@chula-marketplace/db';
import { describe, expect, it } from 'vitest';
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
      markPurged: async (_tx: unknown, id: string) => {
        expect(inTx).toBe(true);
        purgedIds.push(id);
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
});
