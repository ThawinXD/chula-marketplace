import { createHash, randomBytes } from 'node:crypto';
import type { Db } from '@chula-marketplace/db';
import {
  LIMITS,
  publicNameOf,
  RATE_LIMITS,
  type AuthLoginResponse,
  type DataExportAllowance,
  type GoogleAuthRequest,
  type MeResponse,
  type PolicyAckResponse,
  type SessionInfo,
} from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import { AppError } from '../common/app-error.ts';
import type { Config } from '../common/config.ts';
import type { Limiters } from '../common/limiters.ts';
import type { RequestActor, RequestContext } from '../common/request-context.ts';
import { CONFIG, DB, LIMITERS, PINO_LOGGER } from '../common/tokens.ts';
import { GoogleAuthAdapter } from '../data/adapters/google-auth.adapter.ts';
import { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import { ConsentsRepository } from '../data/repositories/consents.repository.ts';
import { ItemsRepository } from '../data/repositories/items.repository.ts';
import { NotificationsRepository } from '../data/repositories/notifications.repository.ts';
import { OutboxRepository } from '../data/repositories/outbox.repository.ts';
import { SessionsRepository } from '../data/repositories/sessions.repository.ts';
import { UsersRepository } from '../data/repositories/users.repository.ts';
import { NotificationEmailService } from './notification-email.service.ts';

function sha256Hex(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

/** Extracts a coarse browser + OS family pair for suspicious-session detection. */
export function userAgentFamily(ua: string | null): string {
  if (!ua) return 'unknown:unknown';
  const lower = ua.toLowerCase();

  let browser = 'other';
  if (lower.includes('edg/') || lower.includes('edge/')) browser = 'edge';
  else if (lower.includes('firefox/') || lower.includes('fxios/')) browser = 'firefox';
  else if (lower.includes('chrome/') || lower.includes('crios/')) browser = 'chrome';
  else if (lower.includes('safari/')) browser = 'safari';

  let os = 'other';
  if (lower.includes('iphone') || lower.includes('ipad') || lower.includes('ios')) os = 'ios';
  else if (lower.includes('android')) os = 'android';
  else if (lower.includes('windows')) os = 'windows';
  else if (lower.includes('mac os x') || lower.includes('macintosh')) os = 'macos';
  else if (lower.includes('linux')) os = 'linux';

  return `${browser}:${os}`;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(PINO_LOGGER) private readonly logger: Logger,
    private readonly googleAuth: GoogleAuthAdapter,
    private readonly usersRepo: UsersRepository,
    private readonly sessionsRepo: SessionsRepository,
    private readonly consentsRepo: ConsentsRepository,
    private readonly accessLogsRepo: AccessLogsRepository,
    private readonly itemsRepo: ItemsRepository,
    private readonly outboxRepo: OutboxRepository,
    @Inject(LIMITERS) private readonly limiters: Limiters,
    private readonly notificationEmailService: NotificationEmailService,
    private readonly notificationsRepo: NotificationsRepository,
  ) {}

  /**
   * Resolves a raw opaque session token into a RequestActor, enforcing revocation,
   * absolute expiry, idle timeout, and active user status. Updates last_active_at
   * asynchronously at most once every 5 minutes.
   */
  async validateSession(rawToken: string, clientIp: string | null): Promise<RequestActor | null> {
    if (!rawToken) return null;
    const row = await this.sessionsRepo.findActiveByTokenHash(
      this.db,
      sha256Hex(rawToken),
      this.config.SESSION_IDLE_DAYS,
    );
    if (!row || row.status !== 'ACTIVE') return null;

    const staleMs = LIMITS.sessionTouchIntervalSeconds * 1000;
    if (Date.now() - row.lastActiveAt.getTime() >= staleMs) {
      void this.sessionsRepo.touchLastActive(this.db, row.sessionId, clientIp).catch((error) => {
        this.logger.warn(
          { err: error instanceof Error ? error.message : String(error), sessionId: row.sessionId },
          'Failed to touch session last_active_at',
        );
      });
    }

    return {
      userId: row.userId,
      role: row.role,
      sessionId: row.sessionId,
      sessionCreatedAt: row.sessionCreatedAt,
      isChulaVerified: row.isChulaVerified,
      userCreatedAt: row.userCreatedAt,
    };
  }

  async needsPolicyAck(userId: string): Promise<boolean> {
    const acked = await this.consentsRepo.findLatestPolicyVersions(this.db, userId);
    return (
      acked.tos !== this.config.POLICY_TOS_VERSION ||
      acked.privacy !== this.config.POLICY_PRIVACY_VERSION
    );
  }

  async loginWithGoogle(ctx: RequestContext, input: GoogleAuthRequest): Promise<AuthLoginResponse> {
    const claims = await this.googleAuth.verifyIdToken(input.idToken);
    if (!claims || claims.email_verified !== true || claims.nonce !== input.nonce) {
      throw new AppError('UNAUTHENTICATED');
    }

    if (input.reauth) {
      if (!ctx.actor) {
        throw new AppError('UNAUTHENTICATED');
      }
      const existingGoogleId = await this.usersRepo.findGoogleIdById(this.db, ctx.actor.userId);
      if (!existingGoogleId || existingGoogleId !== claims.sub) {
        throw new AppError('REAUTH_ACCOUNT_MISMATCH');
      }
    }

    const isChulaVerified = claims.hd === this.config.CHULA_HD;
    if (this.config.AUTH_REQUIRE_CHULA && !isChulaVerified) {
      throw new AppError('CHULA_ACCOUNT_REQUIRED');
    }

    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = sha256Hex(rawToken);
    const createdIp = ctx.client?.ip ?? '127.0.0.1';
    const userAgent = ctx.client?.ua ?? null;

    return this.db.transaction().execute(async (tx) => {
      // Lock the user row first so verification updates and listing locks stay deadlock-free.
      const existing = await this.usersRepo.findByGoogleIdForUpdate(tx, claims.sub);
      const user = await this.usersRepo.upsertFromGoogle(tx, {
        googleId: claims.sub,
        email: claims.email ?? null,
        displayName: claims.name ?? null,
        publicName: publicNameOf(claims),
        avatarUrl: claims.picture ?? null,
        isChulaVerified,
      });

      if (user.status === 'BANNED') {
        throw new AppError('ACCOUNT_BANNED');
      }

      // Only the sign-in that inserted the account welcomes it; later sign-ins update the row.
      if (user.created) {
        await this.outboxRepo.enqueue(tx, 'EMAIL_WELCOME', { userId: user.id });
      }

      if (
        existing !== null &&
        existing.isChulaVerified !== user.isChulaVerified &&
        user.status === 'ACTIVE'
      ) {
        const liveItemIds = await this.itemsRepo.touchLiveBySeller(tx, user.id);
        for (const itemId of liveItemIds) {
          await this.outboxRepo.enqueue(tx, 'SEARCH_SYNC', { itemId });
        }
      }

      const country = ctx.client?.country?.toUpperCase() ?? null;
      let suspicious = false;
      if (country !== null && country !== 'TH') {
        const recentUas = await this.sessionsRepo.findRecentUserAgents(tx, user.id, 90);
        const currentFamily = userAgentFamily(userAgent);
        const seenFamilies = new Set(recentUas.map((ua) => userAgentFamily(ua)));
        suspicious = !seenFamilies.has(currentFamily);
      }

      await this.sessionsRepo.create(tx, {
        userId: user.id,
        tokenHash,
        createdIp,
        userAgent,
        maxDays: this.config.SESSION_MAX_DAYS,
      });

      if (input.reauth && ctx.actor) {
        await this.sessionsRepo.revokeById(tx, ctx.actor.sessionId);
      }

      const actorType = user.role === 'ADMIN' ? 'ADMIN' : 'USER';
      await this.accessLogsRepo.insert(tx, ctx, 'AUTH_LOGIN', {
        actorType,
        actorId: user.id,
        metadata: input.reauth ? { reauth: true } : {},
      });

      if (suspicious && country) {
        await this.accessLogsRepo.insert(tx, ctx, 'SUSPICIOUS_SESSION', {
          actorType,
          actorId: user.id,
          metadata: { country },
        });
      }

      const acked = await this.consentsRepo.findLatestPolicyVersions(tx, user.id);
      const needsPolicyAck =
        acked.tos !== this.config.POLICY_TOS_VERSION ||
        acked.privacy !== this.config.POLICY_PRIVACY_VERSION;

      return {
        sessionToken: rawToken,
        user: {
          id: user.id,
          role: user.role,
          isChulaVerified: user.isChulaVerified,
          createdAt: user.createdAt.toISOString(),
        },
        needsPolicyAck,
      };
    });
  }

  async logout(ctx: RequestContext): Promise<void> {
    const actor = ctx.actor!;
    await this.db.transaction().execute(async (tx) => {
      await this.sessionsRepo.revokeById(tx, actor.sessionId);
      await this.accessLogsRepo.insert(tx, ctx, 'AUTH_LOGOUT', { targetId: actor.sessionId });
    });
  }

  async getMe(ctx: RequestContext): Promise<MeResponse> {
    const userId = ctx.actor!.userId;
    const [
      profileRow,
      liveCount,
      ackedPolicyVersions,
      dataExport,
      notificationEmail,
      unreadNotifications,
    ] = await Promise.all([
      this.usersRepo.getProfile(this.db, userId),
      this.itemsRepo.countLiveBySeller(this.db, userId),
      this.consentsRepo.findLatestPolicyVersions(this.db, userId),
      this.dataExportAllowance(userId),
      this.notificationEmailService.getState(userId),
      this.notificationsRepo.countUnreadForSeller(this.db, userId, LIMITS.notificationsShown),
    ]);

    if (!profileRow) {
      throw new AppError('UNAUTHENTICATED');
    }

    const imgBase = this.config.IMG_PUBLIC_BASE.replace(/\/$/, '');
    const needsPolicyAck =
      ackedPolicyVersions.tos !== this.config.POLICY_TOS_VERSION ||
      ackedPolicyVersions.privacy !== this.config.POLICY_PRIVACY_VERSION;

    return {
      id: profileRow.id,
      role: profileRow.role,
      email: profileRow.email,
      displayName: profileRow.displayName,
      profile: {
        publicName: profileRow.publicName,
        customName: profileRow.customName,
        avatarUrl: profileRow.avatarObjectKey ? `${imgBase}/${profileRow.avatarObjectKey}` : null,
        defaultDormBuildingId: profileRow.defaultDormBuildingId,
        defaultContactLinks: profileRow.defaultContactLinks,
        isChulaVerified: profileRow.isChulaVerified,
      },
      quota: {
        live: liveCount,
        max: this.config.MAX_ACTIVE_LISTINGS,
      },
      dataExport,
      emailPreferences: {
        expiryReminders: profileRow.emailExpiryReminders,
        moderationNotices: profileRow.emailModerationNotices,
      },
      notificationEmail,
      unreadNotifications,
      needsPolicyAck,
      ackedPolicyVersions,
    };
  }

  /**
   * Reads, without consuming, how many "my data" downloads the user has left in the current
   * window of the `export` rate limit, which `GET /me/export` consumes. The limiter is in
   * memory, so an API restart gives everyone a fresh allowance, the same as the limit itself.
   */
  private async dataExportAllowance(userId: string): Promise<DataExportAllowance> {
    const max = RATE_LIMITS.export.points;
    const res = await this.limiters.export.get(userId);
    const left = res ? Math.max(0, max - res.consumedPoints) : max;
    return {
      left,
      max,
      retryAfterSec: left === 0 && res ? Math.max(1, Math.ceil(res.msBeforeNext / 1000)) : null,
    };
  }

  async acknowledgePolicies(ctx: RequestContext): Promise<PolicyAckResponse> {
    const userId = ctx.actor!.userId;
    const tosVersion = this.config.POLICY_TOS_VERSION;
    const privacyVersion = this.config.POLICY_PRIVACY_VERSION;

    await this.db.transaction().execute(async (tx) => {
      await this.consentsRepo.insertPolicyAcks(tx, {
        userId,
        tosVersion,
        privacyVersion,
        ipAddress: ctx.client?.ip ?? null,
      });
      await this.accessLogsRepo.insert(tx, ctx, 'POLICY_ACK_RECORDED', {
        targetId: userId,
        metadata: { tosVersion, privacyVersion },
      });
    });

    return {
      ackedPolicyVersions: {
        tos: tosVersion,
        privacy: privacyVersion,
      },
    };
  }

  async listSessions(ctx: RequestContext): Promise<SessionInfo[]> {
    const actor = ctx.actor!;
    const rows = await this.sessionsRepo.listActiveByUser(
      this.db,
      actor.userId,
      this.config.SESSION_IDLE_DAYS,
    );
    return rows.map((row) => ({
      id: row.id,
      createdIp: row.createdIp,
      lastIp: row.lastIp,
      userAgent: row.userAgent,
      lastActiveAt: row.lastActiveAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      isCurrent: row.id === actor.sessionId,
    }));
  }

  async revokeSession(ctx: RequestContext, sessionId: string): Promise<void> {
    const actor = ctx.actor!;
    await this.db.transaction().execute(async (tx) => {
      const revoked = await this.sessionsRepo.revokeOwned(tx, sessionId, actor.userId);
      if (!revoked) {
        throw new AppError('NOT_FOUND');
      }
      await this.accessLogsRepo.insert(tx, ctx, 'SESSION_REVOKED', { targetId: sessionId });
    });
  }

  async revokeOtherSessions(ctx: RequestContext): Promise<void> {
    const actor = ctx.actor!;
    await this.db.transaction().execute(async (tx) => {
      const revokedCount = await this.sessionsRepo.revokeOthers(tx, actor.userId, actor.sessionId);
      await this.accessLogsRepo.insert(tx, ctx, 'SESSION_REVOKED', {
        targetId: actor.userId,
        metadata: { scope: 'others', revokedCount },
      });
    });
  }
}
