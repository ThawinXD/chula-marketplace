import type { Db } from '@chula-marketplace/db';
import type { UserRole, UserStatus } from '@chula-marketplace/shared';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../common/app-error.ts';
import type { Config } from '../common/config.ts';
import type { RequestContext } from '../common/request-context.ts';
import type { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import type { AvatarsRepository } from '../data/repositories/avatars.repository.ts';
import type { ImagesRepository } from '../data/repositories/images.repository.ts';
import type { ItemsRepository } from '../data/repositories/items.repository.ts';
import type { OutboxRepository } from '../data/repositories/outbox.repository.ts';
import type { ReportsRepository } from '../data/repositories/reports.repository.ts';
import type { SessionsRepository } from '../data/repositories/sessions.repository.ts';
import type { TagsRepository } from '../data/repositories/tags.repository.ts';
import type { UsersRepository } from '../data/repositories/users.repository.ts';
import { ModerationService } from './moderation.service.ts';
import type { PurgeService } from './purge.service.ts';

function adminContext(userId = 'admin-1'): RequestContext {
  return {
    requestId: 'req-mod-test',
    actor: {
      userId,
      role: 'ADMIN',
      sessionId: 'sess-admin',
      sessionCreatedAt: new Date(),
      isChulaVerified: true,
      userCreatedAt: new Date(),
    },
    client: { ip: '203.0.113.10', ua: null, country: 'TH' },
  };
}

function makeHarness(target: { id: string; role: UserRole; status: UserStatus } | null) {
  const tx = { kind: 'tx' };
  const transactionExecute = vi.fn(async (cb: (t: unknown) => Promise<unknown>) => cb(tx));
  const db = { transaction: () => ({ execute: transactionExecute }) } as unknown as Db;

  const banUserSpy = vi.fn();
  const findForUpdateWithStatus = vi.fn().mockResolvedValue(target);
  const usersRepo = { findForUpdateWithStatus, banUser: banUserSpy } as unknown as UsersRepository;

  const service = new ModerationService(
    db,
    { IMG_PUBLIC_BASE: 'http://img.localhost:3902' } as Config,
    {} as ItemsRepository,
    {} as ImagesRepository,
    {} as TagsRepository,
    {} as ReportsRepository,
    usersRepo,
    {} as AvatarsRepository,
    { revokeAllForUser: vi.fn() } as unknown as SessionsRepository,
    {} as OutboxRepository,
    {} as AccessLogsRepository,
    {} as PurgeService,
  );

  return { service, transactionExecute, banUserSpy };
}

describe('ModerationService.banUser', () => {
  it('rejects self-ban with INVALID_STATE before opening a transaction', async () => {
    const { service, transactionExecute } = makeHarness({
      id: 'admin-1',
      role: 'ADMIN',
      status: 'ACTIVE',
    });

    await expect(service.banUser(adminContext('admin-1'), 'admin-1', { reason: 'SCAM' })).rejects.toMatchObject(
      { code: 'INVALID_STATE' } satisfies Partial<AppError>,
    );
    expect(transactionExecute).not.toHaveBeenCalled();
  });

  it('rejects banning another ADMIN account with FORBIDDEN', async () => {
    const { service, banUserSpy } = makeHarness({
      id: 'admin-2',
      role: 'ADMIN',
      status: 'ACTIVE',
    });

    await expect(service.banUser(adminContext('admin-1'), 'admin-2', { reason: 'SCAM' })).rejects.toMatchObject(
      { code: 'FORBIDDEN' } satisfies Partial<AppError>,
    );
    expect(banUserSpy).not.toHaveBeenCalled();
  });

  it('rejects banning non-ACTIVE accounts with INVALID_STATE', async () => {
    const { service, banUserSpy } = makeHarness({
      id: 'user-1',
      role: 'USER',
      status: 'BANNED',
    });

    await expect(service.banUser(adminContext('admin-1'), 'user-1', { reason: 'SCAM' })).rejects.toMatchObject(
      { code: 'INVALID_STATE' } satisfies Partial<AppError>,
    );
    expect(banUserSpy).not.toHaveBeenCalled();
  });
});
