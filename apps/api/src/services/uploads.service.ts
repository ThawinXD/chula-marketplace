import { randomUUID } from 'node:crypto';
import {
  LIMITS,
  maxUnpublishedUploadsFor,
  type UploadSlotsRequest,
  type UploadSlotsResponse,
} from '@chula-marketplace/shared';
import { BUCKETS } from '@chula-marketplace/storage';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.ts';
import type { Config } from '../common/config.ts';
import { CONFIG } from '../common/tokens.ts';
import type { RequestContext } from '../common/request-context.ts';
import { StorageAdapter } from '../data/adapters/storage.adapter.ts';

const DAY_MS = 24 * 3_600_000;

@Injectable()
export class UploadsService {
  // Tracks issued presigned slot IDs per user until their presigned POST expires or they are consumed/discarded.
  private readonly issuedSlots = new Map<string, Map<string, number>>();
  private readonly userLocks = new Map<string, Promise<void>>();

  constructor(
    private readonly storage: StorageAdapter,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  /**
   * Issues presigned POST upload slots into the private `uploads` bucket, at most one listing's
   * worth of photos at a time, enforcing the per-user limit of two listings' worth of unpublished
   * uploads across both recent uploaded objects (24h) and still-valid unuploaded slot reservations.
   */
  async issueSlots(ctx: RequestContext, req: UploadSlotsRequest): Promise<UploadSlotsResponse> {
    const userId = ctx.actor!.userId;
    const perListingMax = this.config.IMAGES_PER_LISTING_MAX;
    if (req.files.length > perListingMax) {
      throw new AppError('VALIDATION_FAILED', {
        fields: { files: 'IMAGE_COUNT' },
        min: 1,
        max: perListingMax,
      });
    }
    return this.withUserLock(userId, async () => {
      const prefix = `${userId}/`;
      const existing = await this.storage.list(BUCKETS.uploads, prefix);
      const now = Date.now();
      const cutoff = now - DAY_MS;

      const countedIds = new Set<string>();
      for (const obj of existing) {
        if (obj.lastModified.getTime() > cutoff) {
          const uploadId = obj.key.startsWith(prefix) ? obj.key.slice(prefix.length) : obj.key;
          countedIds.add(uploadId);
        }
      }

      const activeSlots = this.pruneAndGetSlots(userId, now);
      if (activeSlots) {
        for (const uploadId of activeSlots.keys()) {
          countedIds.add(uploadId);
        }
      }

      if (countedIds.size + req.files.length > maxUnpublishedUploadsFor(perListingMax)) {
        throw new AppError('UPLOAD_LIMIT_REACHED');
      }

      const expiresAtMs = Date.now() + LIMITS.uploadSlotTtlSeconds * 1000;
      const expiresAt = new Date(expiresAtMs).toISOString();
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

      let userSlots = this.issuedSlots.get(userId);
      if (!userSlots) {
        userSlots = new Map<string, number>();
        this.issuedSlots.set(userId, userSlots);
      }
      for (const slot of slots) {
        userSlots.set(slot.uploadId, expiresAtMs);
      }

      return { slots };
    });
  }

  /** Releases in-memory slot reservations once uploads have been published, set as avatar, or discarded. */
  consumeSlots(userId: string, uploadIds: readonly string[]): void {
    const userSlots = this.issuedSlots.get(userId);
    if (!userSlots) return;
    for (const uploadId of uploadIds) {
      userSlots.delete(uploadId);
    }
    if (userSlots.size === 0) {
      this.issuedSlots.delete(userId);
    }
  }

  async discardUpload(ctx: RequestContext, uploadId: string): Promise<void> {
    const userId = ctx.actor!.userId;
    await this.withUserLock(userId, async () => {
      await this.storage.deleteMany(BUCKETS.uploads, [`${userId}/${uploadId}`]);
      this.consumeSlots(userId, [uploadId]);
    });
  }

  private pruneAndGetSlots(userId: string, now: number): Map<string, number> | undefined {
    const userSlots = this.issuedSlots.get(userId);
    if (!userSlots) return undefined;
    for (const [uploadId, expiresAtMs] of userSlots) {
      if (expiresAtMs <= now) {
        userSlots.delete(uploadId);
      }
    }
    if (userSlots.size === 0) {
      this.issuedSlots.delete(userId);
      return undefined;
    }
    return userSlots;
  }

  private async withUserLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.userLocks.get(userId) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = prev.then(() => gate);
    this.userLocks.set(userId, tail);
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.userLocks.get(userId) === tail) {
        this.userLocks.delete(userId);
      }
    }
  }
}
