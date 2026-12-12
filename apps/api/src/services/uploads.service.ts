import { randomUUID } from 'node:crypto';
import {
  LIMITS,
  type UploadSlotsRequest,
  type UploadSlotsResponse,
} from '@chula-marketplace/shared';
import { BUCKETS } from '@chula-marketplace/storage';
import { Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.ts';
import type { RequestContext } from '../common/request-context.ts';
import { StorageAdapter } from '../data/adapters/storage.adapter.ts';

const DAY_MS = 24 * 3_600_000;

@Injectable()
export class UploadsService {
  constructor(private readonly storage: StorageAdapter) {}

  /**
   * Issues 1-3 presigned POST upload slots into the private `uploads` bucket,
   * enforcing the per-user limit of 6 unpublished uploads within the last 24 hours.
   */
  async issueSlots(ctx: RequestContext, req: UploadSlotsRequest): Promise<UploadSlotsResponse> {
    const userId = ctx.actor!.userId;
    const existing = await this.storage.list(BUCKETS.uploads, `${userId}/`);
    const cutoff = Date.now() - DAY_MS;
    const recentCount = existing.filter((obj) => obj.lastModified.getTime() > cutoff).length;

    if (recentCount + req.files.length > LIMITS.maxUnpublishedUploads) {
      throw new AppError('UPLOAD_LIMIT_REACHED');
    }

    const expiresAt = new Date(Date.now() + LIMITS.uploadSlotTtlSeconds * 1000).toISOString();
    const slots = await Promise.all(
      req.files.map(async (file) => {
        const uploadId = randomUUID();
        const post = await this.storage.presignPost({
          key: `${userId}/${uploadId}`,
          contentType: file.contentType,
          maxBytes: LIMITS.uploadMaxBytes,
          expiresSeconds: LIMITS.uploadSlotTtlSeconds,
        });
        return {
          uploadId,
          url: post.url,
          fields: post.fields,
          expiresAt,
        };
      }),
    );

    return { slots };
  }

  async discardUpload(ctx: RequestContext, uploadId: string): Promise<void> {
    const userId = ctx.actor!.userId;
    await this.storage.deleteMany(BUCKETS.uploads, [`${userId}/${uploadId}`]);
  }
}
