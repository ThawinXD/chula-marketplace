import type { Db } from '@chula-marketplace/db';
import { LIMITS, type DeleteAccountResponse } from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.ts';
import type { RequestContext } from '../common/request-context.ts';
import { DB } from '../common/tokens.ts';
import { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import { AvatarsRepository } from '../data/repositories/avatars.repository.ts';
import { ConsentsRepository } from '../data/repositories/consents.repository.ts';
import { ErasuresRepository } from '../data/repositories/erasures.repository.ts';
import { ImagesRepository } from '../data/repositories/images.repository.ts';
import { ItemsRepository } from '../data/repositories/items.repository.ts';
import { OutboxRepository } from '../data/repositories/outbox.repository.ts';
import { ReportsRepository } from '../data/repositories/reports.repository.ts';
import { SessionsRepository } from '../data/repositories/sessions.repository.ts';
import { UsersRepository } from '../data/repositories/users.repository.ts';
import { PurgeService } from './purge.service.ts';
import { assertActiveUser } from './user-assertions.ts';

@Injectable()
export class ErasureService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly usersRepo: UsersRepository,
    private readonly sessionsRepo: SessionsRepository,
    private readonly itemsRepo: ItemsRepository,
    private readonly imagesRepo: ImagesRepository,
    private readonly avatarsRepo: AvatarsRepository,
    private readonly erasuresRepo: ErasuresRepository,
    private readonly consentsRepo: ConsentsRepository,
    private readonly outboxRepo: OutboxRepository,
    private readonly reportsRepo: ReportsRepository,
    private readonly accessLogsRepo: AccessLogsRepository,
    private readonly purgeService: PurgeService,
  ) {}

  /**
   * Erases the signed-in user's account after verifying the session is at most 15 minutes old.
   * Revokes sessions, removes live/under-review listings, preserves legal-held evidence,
   * snapshots erasures, scrubs PII, logs ACCOUNT_DELETED, and immediately purges unheld media.
   */
  async eraseMyAccount(ctx: RequestContext): Promise<DeleteAccountResponse> {
    const actor = ctx.actor!;
    const maxAgeMs = LIMITS.recentLoginForErasureMinutes * 60_000;
    if (Date.now() - actor.sessionCreatedAt.getTime() > maxAgeMs) {
      throw new AppError('REAUTH_REQUIRED');
    }

    const userId = actor.userId;

    const { removedItemIds, purgeItemIds, purgeAvatarIds } = await this.db
      .transaction()
      .execute(async (tx) => {
        // Lock user row first to serialize against publishes, renews, avatar edits, and concurrent erasures.
        const user = await this.usersRepo.findForUpdateWithStatus(tx, userId);
        assertActiveUser(user);

        await this.sessionsRepo.revokeAllForUser(tx, userId);

        const removed = await this.itemsRepo.removeActiveForSellerErasure(tx, userId);
        await this.reportsRepo.resolveOpenForItems(tx, removed, 'DISMISSED', null);
        for (const itemId of removed) {
          await this.outboxRepo.enqueue(tx, 'SEARCH_SYNC', { itemId });
        }

        const itemsToPurge = await this.imagesRepo.markPendingForSellerErasure(tx, userId);
        const avatarsToPurge = await this.avatarsRepo.markCurrentPending(tx, userId);

        await this.erasuresRepo.snapshotUser(tx, userId);
        await this.consentsRepo.nullIpAddressesForUser(tx, userId);
        await this.usersRepo.scrubForErasure(tx, userId);

        await this.accessLogsRepo.insert(tx, ctx, 'ACCOUNT_DELETED', {
          targetId: userId,
        });

        return {
          removedItemIds: removed,
          purgeItemIds: itemsToPurge,
          purgeAvatarIds: avatarsToPurge,
        };
      });

    for (const itemId of purgeItemIds) {
      await this.purgeService.purgeItemNow(itemId);
    }
    for (const avatarId of purgeAvatarIds) {
      await this.purgeService.purgeAvatarNow(avatarId);
    }

    return { removedItemIds };
  }
}
