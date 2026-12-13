import type { Db } from '@chula-marketplace/db';
import {
  customNameOf,
  normalizeContactLinks,
  type ContactLinks,
  type ProfileMutationResponse,
  type ProfileUpdateRequest,
} from '@chula-marketplace/shared';
import { BUCKETS } from '@chula-marketplace/storage';
import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import { AppError } from '../common/app-error.ts';
import type { Config } from '../common/config.ts';
import type { RequestContext } from '../common/request-context.ts';
import { CONFIG, DB, PINO_LOGGER } from '../common/tokens.ts';
import { StorageAdapter } from '../data/adapters/storage.adapter.ts';
import { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import { AvatarsRepository } from '../data/repositories/avatars.repository.ts';
import { ItemsRepository } from '../data/repositories/items.repository.ts';
import { MetaRepository } from '../data/repositories/meta.repository.ts';
import {
  UsersRepository,
  type UpdateProfileInput,
} from '../data/repositories/users.repository.ts';
import { ImagesService } from './images.service.ts';
import { PurgeService } from './purge.service.ts';
import { UploadsService } from './uploads.service.ts';
import { assertActiveUser } from './user-assertions.ts';

@Injectable()
export class ProfileService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(PINO_LOGGER) private readonly logger: Logger,
    private readonly usersRepo: UsersRepository,
    private readonly avatarsRepo: AvatarsRepository,
    private readonly itemsRepo: ItemsRepository,
    private readonly metaRepo: MetaRepository,
    private readonly accessLogsRepo: AccessLogsRepository,
    private readonly storage: StorageAdapter,
    private readonly imagesService: ImagesService,
    private readonly purgeService: PurgeService,
    private readonly uploadsService: UploadsService,
  ) {}

  async updateProfile(
    ctx: RequestContext,
    req: ProfileUpdateRequest,
  ): Promise<ProfileMutationResponse> {
    const userId = ctx.actor!.userId;
    const patch: UpdateProfileInput = {};
    const changedFields: string[] = [];

    if (req.customName !== undefined) {
      if (req.customName === null) {
        patch.customName = null;
      } else {
        const res = customNameOf(req.customName);
        if (!res.ok) {
          throw new AppError('VALIDATION_FAILED', { fields: { customName: res.reason } });
        }
        patch.customName = res.value;
      }
      changedFields.push('customName');
    }

    if (req.defaultDormBuildingId !== undefined) {
      if (req.defaultDormBuildingId !== null) {
        const ok = await this.metaRepo.isActiveDormBuilding(this.db, req.defaultDormBuildingId);
        if (!ok) {
          throw new AppError('VALIDATION_FAILED', {
            fields: { defaultDormBuildingId: 'UNKNOWN_DORM_BUILDING' },
          });
        }
      }
      patch.defaultDormBuildingId = req.defaultDormBuildingId;
      changedFields.push('defaultDormBuildingId');
    }

    if (req.defaultContactLinks !== undefined) {
      let normalized: ContactLinks | null;
      if (req.defaultContactLinks === null) {
        normalized = null;
      } else {
        const res = normalizeContactLinks(req.defaultContactLinks);
        if (!res.ok) {
          throw new AppError('VALIDATION_FAILED', { fields: res.fields });
        }
        normalized = res.value;
      }
      patch.defaultContactLinks = normalized;
      changedFields.push('defaultContactLinks');
    }

    await this.db.transaction().execute(async (tx) => {
      const user = await this.usersRepo.findForUpdateWithStatus(tx, userId);
      assertActiveUser(user);
      await this.usersRepo.updateProfile(tx, userId, patch);
      await this.accessLogsRepo.insert(tx, ctx, 'PROFILE_UPDATED', {
        targetId: userId,
        metadata: { fields: changedFields },
      });
    });

    return this.buildResponse(userId);
  }

  async setAvatar(ctx: RequestContext, uploadId: string): Promise<ProfileMutationResponse> {
    const userId = ctx.actor!.userId;
    const processed = await this.imagesService.processAvatar(userId, uploadId);

    let replacedAvatarIds: string[];
    try {
      replacedAvatarIds = await this.db.transaction().execute(async (tx) => {
        // Lock user row first so concurrent avatar uploads serialize cleanly.
        const user = await this.usersRepo.findForUpdateWithStatus(tx, userId);
        assertActiveUser(user);
        const oldIds = await this.avatarsRepo.markCurrentPending(tx, userId);
        await this.avatarsRepo.insert(tx, {
          id: processed.avatarId,
          userId,
          objectKey: processed.objectKey,
        });
        await this.accessLogsRepo.insert(tx, ctx, 'AVATAR_CHANGED', { targetId: userId });
        return oldIds;
      });
    } catch (error) {
      void this.storage.deleteMany(BUCKETS.images, [processed.objectKey]).catch(() => undefined);
      throw error;
    }

    // Best-effort delete raw upload after commit.
    this.uploadsService.consumeSlots(userId, [uploadId]);
    void this.storage
      .deleteMany(BUCKETS.uploads, [`${userId}/${uploadId}`])
      .catch((error) => {
        this.logger.warn(
          { err: error instanceof Error ? error.message : String(error), userId },
          'Best-effort deletion of raw avatar upload failed',
        );
      });

    for (const oldId of replacedAvatarIds) {
      await this.purgeService.purgeAvatarNow(oldId);
    }

    return this.buildResponse(userId);
  }

  async removeAvatar(ctx: RequestContext): Promise<ProfileMutationResponse> {
    const userId = ctx.actor!.userId;

    const replacedAvatarIds = await this.db.transaction().execute(async (tx) => {
      const user = await this.usersRepo.findForUpdateWithStatus(tx, userId);
      assertActiveUser(user);
      const oldIds = await this.avatarsRepo.markCurrentPending(tx, userId);
      if (oldIds.length > 0) {
        await this.accessLogsRepo.insert(tx, ctx, 'AVATAR_REMOVED', { targetId: userId });
      }
      return oldIds;
    });

    for (const oldId of replacedAvatarIds) {
      await this.purgeService.purgeAvatarNow(oldId);
    }

    return this.buildResponse(userId);
  }

  private async buildResponse(userId: string): Promise<ProfileMutationResponse> {
    const [row, liveItemIds] = await Promise.all([
      this.usersRepo.getProfile(this.db, userId),
      this.itemsRepo.listLiveIdsBySeller(this.db, userId),
    ]);
    if (!row) {
      throw new AppError('UNAUTHENTICATED');
    }

    const imgBase = this.config.IMG_PUBLIC_BASE.replace(/\/$/, '');
    return {
      profile: {
        publicName: row.publicName,
        customName: row.customName,
        avatarUrl: row.avatarObjectKey ? `${imgBase}/${row.avatarObjectKey}` : null,
        defaultDormBuildingId: row.defaultDormBuildingId,
        defaultContactLinks: row.defaultContactLinks,
        isChulaVerified: row.isChulaVerified,
      },
      liveItemIds,
    };
  }
}
