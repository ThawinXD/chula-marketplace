import type { Db } from '@chula-marketplace/db';
import { RATE_LIMITS } from '@chula-marketplace/shared';
import { describe, expect, it } from 'vitest';
import type { Config } from '../common/config.ts';
import { createLimiters } from '../common/limiters.ts';
import type { RequestContext } from '../common/request-context.ts';
import type { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import type { ItemsRepository } from '../data/repositories/items.repository.ts';
import { ContactService } from './contact.service.ts';

describe('ContactService concurrency', () => {
  it('charges only 1 daily reveal point when concurrent reveals target the same item', async () => {
    const limiters = createLimiters();
    const countedReveals = new Set<string>();
    const insertedEvents: Array<{ repeat?: boolean }> = [];

    const itemsRepo = {
      findLiveContactById: async () => ({
        sellerId: 'seller-1',
        contactLinks: { line: 'https://line.me/ti/p/~seller' },
      }),
    } as unknown as ItemsRepository;

    const accessLogsRepo = {
      hasRecentCountedContactReveal: async (_db: unknown, userId: string, itemId: string) => {
        // Yield microtask so any unserialized concurrent callers would overlap here.
        await Promise.resolve();
        return countedReveals.has(`${userId}:${itemId}`);
      },
      insert: async (
        _db: unknown,
        ctx: RequestContext,
        _eventType: string,
        opts: { targetId?: string; metadata?: { repeat?: boolean } } = {},
      ) => {
        insertedEvents.push({ repeat: opts.metadata?.repeat });
        if (!opts.metadata?.repeat) {
          countedReveals.add(`${ctx.actor!.userId}:${opts.targetId}`);
        }
      },
    } as unknown as AccessLogsRepository;

    const service = new ContactService(
      {} as Db,
      { REVEAL_REQUIRE_CHULA: false } as Config,
      limiters,
      itemsRepo,
      accessLogsRepo,
    );

    const ctx: RequestContext = {
      requestId: 'req-race',
      actor: {
        userId: 'buyer-1',
        role: 'USER',
        sessionId: 'sess-1',
        sessionCreatedAt: new Date(),
        isChulaVerified: true,
        userCreatedAt: new Date(),
      },
      client: { ip: '203.0.113.10', ua: null, country: 'TH' },
    };

    const results = await Promise.all(
      Array.from({ length: 5 }, () => service.reveal(ctx, 'item-1')),
    );

    expect(results).toHaveLength(5);
    for (const res of results) {
      expect(res.remainingToday).toBe(RATE_LIMITS.contact.points - 1);
    }

    const bucketState = await limiters.contact.get('buyer-1');
    expect(bucketState?.consumedPoints).toBe(1);
    expect(insertedEvents.filter((e) => !e.repeat)).toHaveLength(1);
    expect(insertedEvents.filter((e) => e.repeat === true)).toHaveLength(4);
  });
});
