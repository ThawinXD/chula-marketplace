import type { Db } from '@chula-marketplace/db';
import {
  RATE_LIMITS,
  type ContactReveal,
  type ContactState,
} from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.ts';
import type { Config } from '../common/config.ts';
import type { Limiters } from '../common/limiters.ts';
import type { RequestContext } from '../common/request-context.ts';
import { CONFIG, DB, LIMITERS } from '../common/tokens.ts';
import { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import { ItemsRepository } from '../data/repositories/items.repository.ts';

@Injectable()
export class ContactService {
  private readonly revealLocks = new Map<string, Promise<unknown>>();

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(LIMITERS) private readonly limiters: Limiters,
    private readonly itemsRepo: ItemsRepository,
    private readonly accessLogsRepo: AccessLogsRepository,
  ) {}

  /**
   * Returns what the contact card should display for the signed-in user without ever consuming a
   * contact reveal point. Repeat views within 24 hours of a counted reveal are still audit-logged.
   */
  async getState(ctx: RequestContext, itemId: string): Promise<ContactState> {
    const userId = ctx.actor!.userId;
    const item = await this.itemsRepo.findLiveContactById(this.db, itemId);
    if (!item) {
      throw new AppError('NOT_FOUND');
    }

    const links = item.contactLinks ?? {};
    if (item.sellerId === userId) {
      return { state: 'OWNER', links };
    }

    const remainingToday = await this.getRemainingToday(userId);
    if (this.config.REVEAL_REQUIRE_CHULA && !ctx.actor!.isChulaVerified) {
      return { state: 'READY', remainingToday };
    }

    const isRepeat = await this.accessLogsRepo.hasRecentCountedContactReveal(
      this.db,
      userId,
      itemId,
    );
    if (isRepeat) {
      await this.accessLogsRepo.insert(this.db, ctx, 'CONTACT_VIEWED', {
        targetId: itemId,
        metadata: { repeat: true },
      });
      return { state: 'REVEALED', links, remainingToday };
    }

    return { state: 'READY', remainingToday };
  }

  /**
   * Reveals seller contact links. The seller's own listing is neither counted nor logged;
   * a repeat within 24 hours of a counted reveal is logged with metadata.repeat and free;
   * all other reveals consume 1 point from the per-user daily contact bucket.
   * Serialized per (userId, itemId) so concurrent reveal calls never double-charge points.
   */
  async reveal(ctx: RequestContext, itemId: string): Promise<ContactReveal> {
    const userId = ctx.actor!.userId;
    return this.withRevealLock(`${userId}:${itemId}`, async () => {
      const item = await this.itemsRepo.findLiveContactById(this.db, itemId);
      if (!item) {
        throw new AppError('NOT_FOUND');
      }

      const links = item.contactLinks ?? {};
      if (item.sellerId === userId) {
        const remainingToday = await this.getRemainingToday(userId);
        return { links, remainingToday };
      }

      if (this.config.REVEAL_REQUIRE_CHULA && !ctx.actor!.isChulaVerified) {
        throw new AppError('CHULA_ACCOUNT_REQUIRED');
      }

      const isRepeat = await this.accessLogsRepo.hasRecentCountedContactReveal(
        this.db,
        userId,
        itemId,
      );
      if (isRepeat) {
        await this.accessLogsRepo.insert(this.db, ctx, 'CONTACT_VIEWED', {
          targetId: itemId,
          metadata: { repeat: true },
        });
        const remainingToday = await this.getRemainingToday(userId);
        return { links, remainingToday };
      }

      let remainingToday: number;
      try {
        const res = await this.limiters.contact.consume(userId, 1);
        remainingToday = Math.max(0, res.remainingPoints);
      } catch (rejection) {
        const msBeforeNext =
          rejection && typeof rejection === 'object' && 'msBeforeNext' in rejection
            ? Number((rejection as { msBeforeNext: number }).msBeforeNext)
            : 60_000;
        const retryAfterSeconds = Math.max(1, Math.ceil(msBeforeNext / 1000));
        throw new AppError('RATE_LIMITED', undefined, undefined, retryAfterSeconds);
      }

      await this.accessLogsRepo.insert(this.db, ctx, 'CONTACT_VIEWED', {
        targetId: itemId,
      });
      return { links, remainingToday };
    });
  }

  private async withRevealLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.revealLocks.get(key) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(fn);
    this.revealLocks.set(key, next);
    try {
      return await next;
    } finally {
      if (this.revealLocks.get(key) === next) {
        this.revealLocks.delete(key);
      }
    }
  }

  private async getRemainingToday(userId: string): Promise<number> {
    const state = await this.limiters.contact.get(userId);
    if (!state) return RATE_LIMITS.contact.points;
    return Math.max(0, state.remainingPoints);
  }
}
