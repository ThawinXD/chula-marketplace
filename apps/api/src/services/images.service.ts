import { randomUUID } from 'node:crypto';
import { LIMITS } from '@chula-marketplace/shared';
import { BUCKETS } from '@chula-marketplace/storage';
import { Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { AppError } from '../common/app-error.ts';
import { StorageAdapter } from '../data/adapters/storage.adapter.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_INPUT_PIXELS = 40_000_000;

export interface ProcessedListingImage {
  id: string;
  objectKey: string;
  thumbKey: string;
  width: number;
  height: number;
}

export interface ProcessedAvatarImage {
  avatarId: string;
  objectKey: string;
}

export function hasSupportedImageMagicBytes(buf: Buffer): boolean {
  const isJpeg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE);
  const isWebp =
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP';
  return isJpeg || isPng || isWebp;
}

/**
 * Validates raw uploaded image bytes (magic bytes, size, pixel limit) and re-encodes them
 * into EXIF/GPS-free WebP outputs with sharp before storing them in the public `images` bucket.
 */
@Injectable()
export class ImagesService {
  constructor(private readonly storage: StorageAdapter) {}

  async processListingImage(
    userId: string,
    uploadId: string,
    itemId: string,
  ): Promise<ProcessedListingImage> {
    const buf = await this.readAndVerifyRawUpload(userId, uploadId);
    const { fullData, thumbData, width, height } = await this.encodeListingVariants(buf, uploadId);

    const imageId = randomUUID();
    const objectKey = `items/${itemId}/${imageId}-full.webp`;
    const thumbKey = `items/${itemId}/${imageId}-thumb.webp`;
    await Promise.all([
      this.storage.put(BUCKETS.images, objectKey, fullData, 'image/webp'),
      this.storage.put(BUCKETS.images, thumbKey, thumbData, 'image/webp'),
    ]);

    return { id: imageId, objectKey, thumbKey, width, height };
  }

  async processAvatar(userId: string, uploadId: string): Promise<ProcessedAvatarImage> {
    const buf = await this.readAndVerifyRawUpload(userId, uploadId);
    const out = await this.encodeAvatarVariant(buf, uploadId);

    const avatarId = randomUUID();
    const objectKey = `avatars/${avatarId}.webp`;
    await this.storage.put(BUCKETS.images, objectKey, out, 'image/webp');
    return { avatarId, objectKey };
  }

  private async readAndVerifyRawUpload(userId: string, uploadId: string): Promise<Buffer> {
    if (!UUID_RE.test(uploadId)) {
      throw new AppError('IMAGE_INVALID', { uploadId });
    }
    const buf = await this.storage.getBuffer(
      BUCKETS.uploads,
      `${userId}/${uploadId}`,
      LIMITS.uploadMaxBytes,
    );
    if (!buf || buf.length === 0 || buf.length > LIMITS.uploadMaxBytes || !hasSupportedImageMagicBytes(buf)) {
      throw new AppError('IMAGE_INVALID', { uploadId });
    }
    return buf;
  }

  async encodeListingVariants(
    buf: Buffer,
    uploadId: string,
  ): Promise<{ fullData: Buffer; thumbData: Buffer; width: number; height: number }> {
    try {
      // rotate() applies EXIF orientation; omitting withMetadata() strips all EXIF/GPS tags.
      const base = sharp(buf, {
        limitInputPixels: MAX_INPUT_PIXELS,
        failOn: 'error',
        pages: 1,
      }).rotate();

      const [full, thumb] = await Promise.all([
        base
          .clone()
          .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer({ resolveWithObject: true }),
        base
          .clone()
          .resize({
            width: 400,
            height: 400,
            fit: 'cover',
            position: sharp.strategy.attention,
          })
          .webp({ quality: 70 })
          .toBuffer(),
      ]);

      return {
        fullData: full.data,
        thumbData: thumb,
        width: full.info.width,
        height: full.info.height,
      };
    } catch {
      throw new AppError('IMAGE_INVALID', { uploadId });
    }
  }

  async encodeAvatarVariant(buf: Buffer, uploadId: string): Promise<Buffer> {
    try {
      return await sharp(buf, {
        limitInputPixels: MAX_INPUT_PIXELS,
        failOn: 'error',
        pages: 1,
      })
        .rotate()
        .resize({
          width: LIMITS.avatarPx,
          height: LIMITS.avatarPx,
          fit: 'cover',
          position: sharp.strategy.attention,
        })
        .webp({ quality: 80 })
        .toBuffer();
    } catch {
      throw new AppError('IMAGE_INVALID', { uploadId });
    }
  }
}
