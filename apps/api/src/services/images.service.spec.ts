import { randomUUID } from 'node:crypto';
import { LIMITS } from '@chula-marketplace/shared';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { AppError } from '../common/app-error.ts';
import type { StorageAdapter } from '../data/adapters/storage.adapter.ts';
import { hasSupportedImageMagicBytes, ImagesService } from './images.service.ts';

class InMemoryStorage {
  readonly files = new Map<string, Buffer>();

  async getBuffer(bucket: string, key: string): Promise<Buffer | null> {
    return this.files.get(`${bucket}/${key}`) ?? null;
  }

  async put(bucket: string, key: string, body: Buffer): Promise<void> {
    this.files.set(`${bucket}/${key}`, body);
  }
}

async function expectImageInvalid(promise: Promise<unknown>, uploadId: string): Promise<void> {
  try {
    await promise;
    expect.unreachable('expected IMAGE_INVALID');
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    const appErr = error as AppError;
    expect(appErr.code).toBe('IMAGE_INVALID');
    expect(appErr.details).toEqual({ uploadId });
  }
}

describe('ImagesService', () => {
  it('detects JPEG, PNG, and WebP magic bytes and rejects other formats', async () => {
    const jpeg = await sharp({
      create: { width: 10, height: 10, channels: 3, background: { r: 255, g: 0, b: 0 } },
    })
      .jpeg()
      .toBuffer();
    const png = await sharp({
      create: { width: 10, height: 10, channels: 3, background: { r: 0, g: 255, b: 0 } },
    })
      .png()
      .toBuffer();
    const webp = await sharp({
      create: { width: 10, height: 10, channels: 3, background: { r: 0, g: 0, b: 255 } },
    })
      .webp()
      .toBuffer();

    expect(hasSupportedImageMagicBytes(jpeg)).toBe(true);
    expect(hasSupportedImageMagicBytes(png)).toBe(true);
    expect(hasSupportedImageMagicBytes(webp)).toBe(true);
    expect(hasSupportedImageMagicBytes(Buffer.from('GIF89a...'))).toBe(false);
    expect(hasSupportedImageMagicBytes(Buffer.from('<html>not an image</html>'))).toBe(false);
  });

  it('strips EXIF/GPS metadata, applies EXIF orientation, and writes full + thumb WebP variants', async () => {
    const storage = new InMemoryStorage();
    const service = new ImagesService(storage as unknown as StorageAdapter);
    const userId = randomUUID();
    const uploadId = randomUUID();
    const itemId = randomUUID();

    // 600x300 JPEG carrying Orientation=6 (90 deg CW -> 300x600) and GPS/camera EXIF tags.
    const rawJpeg = await sharp({
      create: { width: 600, height: 300, channels: 3, background: { r: 120, g: 80, b: 200 } },
    })
      .jpeg()
      .withMetadata({
        orientation: 6,
        exif: {
          IFD0: { Make: 'TestCam' },
          IFD3: { GPSLatitudeRef: 'N', GPSLongitudeRef: 'E' },
        },
      })
      .toBuffer();

    const rawMeta = await sharp(rawJpeg).metadata();
    expect(rawMeta.exif).toBeDefined();
    expect(rawMeta.orientation).toBe(6);

    storage.files.set(`uploads/${userId}/${uploadId}`, rawJpeg);

    const result = await service.processListingImage(userId, uploadId, itemId);
    expect(result.objectKey).toBe(`items/${itemId}/${result.id}-full.webp`);
    expect(result.thumbKey).toBe(`items/${itemId}/${result.id}-thumb.webp`);
    // Orientation=6 rotated 600x300 into 300x600 without enlarging.
    expect(result.width).toBe(300);
    expect(result.height).toBe(600);

    const fullBuf = storage.files.get(`images/${result.objectKey}`)!;
    const thumbBuf = storage.files.get(`images/${result.thumbKey}`)!;
    const fullMeta = await sharp(fullBuf).metadata();
    const thumbMeta = await sharp(thumbBuf).metadata();

    expect(fullMeta.format).toBe('webp');
    expect(fullMeta.exif).toBeUndefined();
    expect(fullMeta.orientation).toBeUndefined();
    expect(thumbMeta.format).toBe('webp');
    expect(thumbMeta.width).toBe(400);
    expect(thumbMeta.height).toBe(400);
    expect(thumbMeta.exif).toBeUndefined();
  });

  it('downscales oversized images to max 1600px and encodes square 256px avatars without EXIF', async () => {
    const storage = new InMemoryStorage();
    const service = new ImagesService(storage as unknown as StorageAdapter);
    const userId = randomUUID();
    const uploadId = randomUUID();
    const itemId = randomUUID();

    const largePng = await sharp({
      create: { width: 2400, height: 1200, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .png()
      .toBuffer();

    storage.files.set(`uploads/${userId}/${uploadId}`, largePng);
    const listing = await service.processListingImage(userId, uploadId, itemId);
    expect(listing.width).toBe(1600);
    expect(listing.height).toBe(800);

    const avatar = await service.processAvatar(userId, uploadId);
    expect(avatar.objectKey).toBe(`avatars/${avatar.avatarId}.webp`);
    const avatarMeta = await sharp(storage.files.get(`images/${avatar.objectKey}`)!).metadata();
    expect(avatarMeta.format).toBe('webp');
    expect(avatarMeta.width).toBe(LIMITS.avatarPx);
    expect(avatarMeta.height).toBe(LIMITS.avatarPx);
    expect(avatarMeta.exif).toBeUndefined();
  });

  it('rejects non-UUIDs, missing uploads, non-images, truncated JPEGs, >3 MB files, and 50 MP bombs', async () => {
    const storage = new InMemoryStorage();
    const service = new ImagesService(storage as unknown as StorageAdapter);
    const userId = randomUUID();
    const itemId = randomUUID();

    // Non-UUID
    await expectImageInvalid(service.processListingImage(userId, '../escape', itemId), '../escape');

    // Missing object
    const missingId = randomUUID();
    await expectImageInvalid(service.processListingImage(userId, missingId, itemId), missingId);

    // Non-image / polyglot
    const htmlId = randomUUID();
    storage.files.set(`uploads/${userId}/${htmlId}`, Buffer.from('<html><script>alert(1)</script></html>'));
    await expectImageInvalid(service.processListingImage(userId, htmlId, itemId), htmlId);

    // Truncated JPEG (valid magic bytes, corrupt body)
    const truncatedId = randomUUID();
    storage.files.set(
      `uploads/${userId}/${truncatedId}`,
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]),
    );
    await expectImageInvalid(service.processListingImage(userId, truncatedId, itemId), truncatedId);

    // Over 3 MB
    const hugeId = randomUUID();
    const overLimit = Buffer.alloc(LIMITS.uploadMaxBytes + 1);
    overLimit[0] = 0xff;
    overLimit[1] = 0xd8;
    overLimit[2] = 0xff;
    storage.files.set(`uploads/${userId}/${hugeId}`, overLimit);
    await expectImageInvalid(service.processListingImage(userId, hugeId, itemId), hugeId);

    // 50-megapixel decompression bomb (solid PNG compresses to <100 KB, well under 3 MB)
    const bombId = randomUUID();
    const bombPng = await sharp({
      create: { width: 7100, height: 7100, channels: 3, background: { r: 0, g: 0, b: 0 } },
      limitInputPixels: false,
    })
      .png({ compressionLevel: 9 })
      .toBuffer();
    expect(bombPng.length).toBeLessThan(LIMITS.uploadMaxBytes);
    storage.files.set(`uploads/${userId}/${bombId}`, bombPng);
    await expectImageInvalid(service.processListingImage(userId, bombId, itemId), bombId);
  });
});
