import { LIMITS } from '@chula-marketplace/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../common/app-error.ts';
import type { Config } from '../common/config.ts';
import type { RequestContext } from '../common/request-context.ts';
import type { ListedObject, StorageAdapter } from '../data/adapters/storage.adapter.ts';
import { UploadsService } from './uploads.service.ts';

function makeContext(userId = 'user-1'): RequestContext {
  return {
    requestId: 'req-uploads-test',
    actor: {
      userId,
      role: 'USER',
      sessionId: 'sess-1',
      sessionCreatedAt: new Date(),
      isChulaVerified: true,
      userCreatedAt: new Date(),
    },
    client: { ip: '203.0.113.10', ua: null, country: 'TH' },
  };
}

function createHarness(imagesPerListingMax = 3) {
  const uploaded = new Map<string, Date>();
  let seq = 0;

  const storage = {
    list: vi.fn(async (_bucket: string, prefix: string): Promise<ListedObject[]> => {
      const out: ListedObject[] = [];
      for (const [key, lastModified] of uploaded.entries()) {
        if (key.startsWith(prefix)) {
          out.push({ key, lastModified });
        }
      }
      return out;
    }),
    presignPost: vi.fn(async ({ key }: { key: string }) => ({
      url: 'http://upload.localhost/uploads',
      fields: { key, seq: String(++seq) },
    })),
    deleteMany: vi.fn(async (_bucket: string, keys: readonly string[]) => {
      for (const key of keys) {
        uploaded.delete(key);
      }
      return [];
    }),
  } as unknown as StorageAdapter;

  const service = new UploadsService(storage, {
    IMAGES_PER_LISTING_MAX: imagesPerListingMax,
  } as Config);
  return { service, uploaded, storage };
}

function makeSlotReq(count: number) {
  return {
    files: Array.from({ length: count }, () => ({
      contentType: 'image/jpeg' as const,
      size: 1024,
    })),
  };
}

describe('UploadsService pre-upload slot reservation', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts un-uploaded issued slots toward the 6-upload cap without double-counting uploaded ones', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));

    const { service, uploaded } = createHarness();
    const ctx = makeContext('seller-1');

    // Reserve 3 slots, upload only the first one into storage.
    const batch1 = await service.issueSlots(ctx, makeSlotReq(3));
    uploaded.set(`seller-1/${batch1.slots[0]!.uploadId}`, new Date());

    // Reserve 3 more slots -> union is still 6 (1 uploaded + 5 un-uploaded).
    const batch2 = await service.issueSlots(ctx, makeSlotReq(3));
    expect(batch2.slots).toHaveLength(3);

    // A 7th slot must fail even though 5 slots were never uploaded to Garage.
    await expect(service.issueSlots(ctx, makeSlotReq(1))).rejects.toMatchObject<Partial<AppError>>({
      code: 'UPLOAD_LIMIT_REACHED',
    });

    // Consuming 2 un-uploaded/published slots frees capacity immediately.
    service.consumeSlots('seller-1', [batch1.slots[1]!.uploadId, batch2.slots[0]!.uploadId]);
    const batch3 = await service.issueSlots(ctx, makeSlotReq(2));
    expect(batch3.slots).toHaveLength(2);

    // Discarding a slot also frees capacity immediately.
    await service.discardUpload(ctx, batch1.slots[2]!.uploadId);
    const batch4 = await service.issueSlots(ctx, makeSlotReq(1));
    expect(batch4.slots).toHaveLength(1);
  });

  it('expires un-uploaded slot reservations after uploadSlotTtlSeconds', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));

    const { service } = createHarness();
    const ctx = makeContext('seller-2');

    await service.issueSlots(ctx, makeSlotReq(3));
    await service.issueSlots(ctx, makeSlotReq(3));

    await expect(service.issueSlots(ctx, makeSlotReq(1))).rejects.toMatchObject<Partial<AppError>>({
      code: 'UPLOAD_LIMIT_REACHED',
    });

    // Advance past the presigned POST TTL; abandoned slots expire.
    vi.advanceTimersByTime(LIMITS.uploadSlotTtlSeconds * 1000 + 1);

    const fresh = await service.issueSlots(ctx, makeSlotReq(3));
    expect(fresh.slots).toHaveLength(3);
  });

  it('follows IMAGES_PER_LISTING_MAX: one listing of photos per request, two listings unpublished', async () => {
    const { service } = createHarness(5);
    const ctx = makeContext('seller-5');

    await expect(service.issueSlots(ctx, makeSlotReq(6))).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      details: { fields: { files: 'IMAGE_COUNT' }, min: 1, max: 5 },
    });

    await service.issueSlots(ctx, makeSlotReq(5));
    await service.issueSlots(ctx, makeSlotReq(5));
    await expect(service.issueSlots(ctx, makeSlotReq(1))).rejects.toMatchObject({
      code: 'UPLOAD_LIMIT_REACHED',
    });
  });
});
