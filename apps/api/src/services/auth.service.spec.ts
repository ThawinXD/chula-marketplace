import type { Db } from '@chula-marketplace/db';
import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../common/config.ts';
import { createLimiters } from '../common/limiters.ts';
import { createPinoLogger } from '../common/logger.ts';
import type { RequestContext } from '../common/request-context.ts';
import type { GoogleAuthAdapter } from '../data/adapters/google-auth.adapter.ts';
import type { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import type { ConsentsRepository } from '../data/repositories/consents.repository.ts';
import type { ItemsRepository } from '../data/repositories/items.repository.ts';
import type { NotificationsRepository } from '../data/repositories/notifications.repository.ts';
import type { OutboxRepository } from '../data/repositories/outbox.repository.ts';
import type { SessionsRepository } from '../data/repositories/sessions.repository.ts';
import type { UsersRepository } from '../data/repositories/users.repository.ts';
import { AuthService, userAgentFamily } from './auth.service.ts';
import type { NotificationEmailService } from './notification-email.service.ts';

function makeAuthHarness(opts: {
  existing: { id: string; isChulaVerified: boolean } | null;
  claimsHd?: string;
  liveItemIds?: string[];
  /** Whether the upsert inserted the row; defaults to "no row existed before". */
  created?: boolean;
  status?: 'ACTIVE' | 'BANNED';
  unreadNotifications?: number;
}) {
  const tx = { kind: 'tx' };
  const db = {
    transaction: () => ({
      execute: async <T>(fn: (t: unknown) => Promise<T>) => fn(tx),
    }),
  } as unknown as Db;

  const touchLiveBySeller = vi.fn(async () => opts.liveItemIds ?? []);
  const enqueue = vi.fn(async () => undefined);

  const googleAuth = {
    verifyIdToken: vi.fn(async () => ({
      sub: 'google-sub-1',
      email: 'user@example.com',
      email_verified: true,
      name: 'Test User',
      given_name: 'Test',
      family_name: 'User',
      picture: 'https://example.com/p.jpg',
      hd: opts.claimsHd,
      nonce: 'nonce-1',
    })),
  } as unknown as GoogleAuthAdapter;

  const usersRepo = {
    findByGoogleIdForUpdate: vi.fn(async () => opts.existing),
    getProfile: vi.fn(async () => ({
      id: 'user-1',
      role: 'USER' as const,
      email: 'nat.s@student.chula.ac.th',
      displayName: 'ณัฐ สมใจ',
      publicName: 'ณัฐ ส.',
      customName: null,
      avatarObjectKey: null,
      defaultDormBuildingId: 1,
      defaultContactLinks: null,
      isChulaVerified: true,
    })),
    upsertFromGoogle: vi.fn(async (_txArg: unknown, input: { isChulaVerified: boolean }) => ({
      id: opts.existing?.id ?? 'user-new',
      role: 'USER' as const,
      status: opts.status ?? ('ACTIVE' as const),
      isChulaVerified: input.isChulaVerified,
      createdAt: new Date('2026-12-01T00:00:00Z'),
      created: opts.created ?? opts.existing === null,
    })),
  } as unknown as UsersRepository;

  const sessionsRepo = {
    findRecentUserAgents: vi.fn(async () => []),
    create: vi.fn(async () => undefined),
  } as unknown as SessionsRepository;

  const consentsRepo = {
    findLatestPolicyVersions: vi.fn(async () => ({ tos: '1', privacy: '1' })),
  } as unknown as ConsentsRepository;

  const accessLogsRepo = {
    insert: vi.fn(async () => undefined),
  } as unknown as AccessLogsRepository;

  const itemsRepo = {
    touchLiveBySeller,
    countLiveBySeller: vi.fn(async () => 2),
  } as unknown as ItemsRepository;
  const outboxRepo = { enqueue } as unknown as OutboxRepository;
  const limiters = createLimiters();

  const service = new AuthService(
    db,
    {
      CHULA_HD: 'student.chula.ac.th',
      AUTH_REQUIRE_CHULA: false,
      SESSION_MAX_DAYS: 30,
      MAX_ACTIVE_LISTINGS: 5,
      IMG_PUBLIC_BASE: 'http://img.localhost:3902',
      POLICY_TOS_VERSION: '1',
      POLICY_PRIVACY_VERSION: '1',
    } as Config,
    createPinoLogger('silent', 'test'),
    googleAuth,
    usersRepo,
    sessionsRepo,
    consentsRepo,
    accessLogsRepo,
    itemsRepo,
    outboxRepo,
    limiters,
    { getState: vi.fn(async () => ({ address: null, pending: null })) } as unknown as NotificationEmailService,
    { countUnreadForSeller: vi.fn(async () => opts.unreadNotifications ?? 0) } as unknown as NotificationsRepository,
  );

  const ctx: RequestContext = {
    requestId: 'req-auth-test',
    actor: null,
    client: { ip: '203.0.113.10', ua: 'Chrome', country: 'TH' },
  };

  return { service, ctx, tx, touchLiveBySeller, enqueue, limiters };
}

describe('userAgentFamily', () => {
  it('classifies common browser and OS families consistently', () => {
    expect(
      userAgentFamily(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('safari:ios');
    expect(
      userAgentFamily(
        'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      ),
    ).toBe('chrome:android');
    expect(
      userAgentFamily(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
      ),
    ).toBe('edge:windows');
    expect(userAgentFamily(null)).toBe('unknown:unknown');
  });
});

describe('AuthService.loginWithGoogle seller verification search sync', () => {
  it('touches live listings and enqueues SEARCH_SYNC when isChulaVerified changes', async () => {
    const { service, ctx, tx, touchLiveBySeller, enqueue } = makeAuthHarness({
      existing: { id: 'user-1', isChulaVerified: true },
      claimsHd: undefined,
      liveItemIds: ['item-1', 'item-2'],
    });

    const result = await service.loginWithGoogle(ctx, { idToken: 'tok', nonce: 'nonce-1' });
    expect(result.user.isChulaVerified).toBe(false);
    expect(touchLiveBySeller).toHaveBeenCalledWith(tx, 'user-1');
    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(enqueue).toHaveBeenNthCalledWith(1, tx, 'SEARCH_SYNC', { itemId: 'item-1' });
    expect(enqueue).toHaveBeenNthCalledWith(2, tx, 'SEARCH_SYNC', { itemId: 'item-2' });
  });

  it('does not touch listings or enqueue SEARCH_SYNC when verification status is unchanged or user is new', async () => {
    const unchanged = makeAuthHarness({
      existing: { id: 'user-1', isChulaVerified: true },
      claimsHd: 'student.chula.ac.th',
      liveItemIds: ['item-1'],
    });
    await unchanged.service.loginWithGoogle(unchanged.ctx, { idToken: 'tok', nonce: 'nonce-1' });
    expect(unchanged.touchLiveBySeller).not.toHaveBeenCalled();
    expect(unchanged.enqueue).not.toHaveBeenCalled();

    const created = makeAuthHarness({
      existing: null,
      claimsHd: 'student.chula.ac.th',
      liveItemIds: [],
    });
    await created.service.loginWithGoogle(created.ctx, { idToken: 'tok', nonce: 'nonce-1' });
    expect(created.touchLiveBySeller).not.toHaveBeenCalled();
    expect(created.enqueue).not.toHaveBeenCalledWith(expect.anything(), 'SEARCH_SYNC', expect.anything());
  });
});

describe('AuthService.loginWithGoogle welcome email', () => {
  it('queues one EMAIL_WELCOME in the sign-in transaction when the sign-in creates the account', async () => {
    const { service, ctx, tx, enqueue } = makeAuthHarness({ existing: null });
    await service.loginWithGoogle(ctx, { idToken: 'tok', nonce: 'nonce-1' });
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith(tx, 'EMAIL_WELCOME', { userId: 'user-new' });
  });

  it('queues nothing when a returning user signs in', async () => {
    const { service, ctx, enqueue } = makeAuthHarness({
      existing: { id: 'user-1', isChulaVerified: true },
      claimsHd: 'student.chula.ac.th',
    });
    await service.loginWithGoogle(ctx, { idToken: 'tok', nonce: 'nonce-1' });
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('goes by whether the upsert inserted the row, so a racing second first sign-in sends no second welcome', async () => {
    // Both racing sign-ins read "no row yet"; only the one whose INSERT won reports created.
    const { service, ctx, enqueue } = makeAuthHarness({ existing: null, created: false });
    await service.loginWithGoogle(ctx, { idToken: 'tok', nonce: 'nonce-1' });
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('queues nothing for a banned account, whose sign-in fails', async () => {
    const { service, ctx, enqueue } = makeAuthHarness({
      existing: { id: 'user-1', isChulaVerified: true },
      status: 'BANNED',
      created: false,
    });
    await expect(service.loginWithGoogle(ctx, { idToken: 'tok', nonce: 'nonce-1' })).rejects.toMatchObject({
      code: 'ACCOUNT_BANNED',
    });
    expect(enqueue).not.toHaveBeenCalled();
  });
});

describe('AuthService.getMe', () => {
  it('returns owner-only email and displayName outside profile', async () => {
    const { service, ctx } = makeAuthHarness({ existing: { id: 'user-1', isChulaVerified: true } });
    const me = await service.getMe({
      ...ctx,
      actor: {
        userId: 'user-1',
        role: 'USER',
        sessionId: 'sess-1',
        sessionCreatedAt: new Date(),
        isChulaVerified: true,
        userCreatedAt: new Date(),
      },
    });

    expect(me.email).toBe('nat.s@student.chula.ac.th');
    expect(me.displayName).toBe('ณัฐ สมใจ');
    expect(me.profile).toEqual({
      publicName: 'ณัฐ ส.',
      customName: null,
      avatarUrl: null,
      defaultDormBuildingId: 1,
      defaultContactLinks: null,
      isChulaVerified: true,
    });
    expect(me.quota).toEqual({ live: 2, max: 5 });
    expect(me.unreadNotifications).toBe(0);
    expect(me.needsPolicyAck).toBe(false);
  });

  it('reports how many data downloads are left in the current 24-hour window', async () => {
    const { service, ctx, limiters } = makeAuthHarness({ existing: { id: 'user-1', isChulaVerified: true } });
    const meCtx: RequestContext = {
      ...ctx,
      actor: {
        userId: 'user-1',
        role: 'USER',
        sessionId: 'sess-1',
        sessionCreatedAt: new Date(),
        isChulaVerified: true,
        userCreatedAt: new Date(),
      },
    };

    expect((await service.getMe(meCtx)).dataExport).toEqual({ left: 3, max: 3, retryAfterSec: null });

    await limiters.export.consume('user-1');
    expect((await service.getMe(meCtx)).dataExport).toEqual({ left: 2, max: 3, retryAfterSec: null });

    await limiters.export.consume('user-1');
    await limiters.export.consume('user-1');
    const used = (await service.getMe(meCtx)).dataExport;
    expect(used.left).toBe(0);
    expect(used.max).toBe(3);
    expect(used.retryAfterSec).toBeGreaterThan(86_000);
    expect(used.retryAfterSec).toBeLessThanOrEqual(86_400);

    // Another user's downloads don't count against this one.
    await limiters.export.consume('user-2');
    expect((await service.getMe(meCtx)).dataExport.left).toBe(0);
  });
});
