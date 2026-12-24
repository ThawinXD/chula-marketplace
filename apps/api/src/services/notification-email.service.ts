import { randomUUID } from 'node:crypto';
import type { Db } from '@chula-marketplace/db';
import {
  LIMITS,
  RATE_LIMITS,
  type NotificationEmailRequest,
  type NotificationEmailState,
  type NotificationEmailVerify,
} from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.ts';
import type { Limiters } from '../common/limiters.ts';
import type { RequestContext } from '../common/request-context.ts';
import { DB, LIMITERS } from '../common/tokens.ts';
import { EmailVerificationCodes } from '../data/adapters/email-verification-code.ts';
import { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import {
  NotificationEmailsRepository,
  type VerificationRow,
} from '../data/repositories/notification-emails.repository.ts';
import { OutboxRepository } from '../data/repositories/outbox.repository.ts';
import { UsersRepository } from '../data/repositories/users.repository.ts';
import { assertActiveUser } from './user-assertions.ts';

type VerifyOutcome =
  | { ok: true; state: NotificationEmailState }
  | { ok: false; attemptsLeft: number }
  | { ok: false; expired: true };

function toState(
  address: string | null,
  verification: VerificationRow | null,
  now = new Date(),
): NotificationEmailState {
  const pending =
    verification && verification.expiresAt.getTime() > now.getTime()
      ? {
          email: verification.email,
          expiresAt: verification.expiresAt.toISOString(),
          resendAvailableAt: new Date(
            verification.createdAt.getTime() + LIMITS.emailCodeResendSeconds * 1000,
          ).toISOString(),
          sendFailed: verification.sendFailedAt !== null,
        }
      : null;

  return { address, pending };
}

@Injectable()
export class NotificationEmailService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(LIMITERS) private readonly limiters: Limiters,
    private readonly usersRepo: UsersRepository,
    private readonly notificationEmailsRepo: NotificationEmailsRepository,
    private readonly outboxRepo: OutboxRepository,
    private readonly accessLogsRepo: AccessLogsRepository,
    private readonly codes: EmailVerificationCodes,
  ) {}

  async getState(userId: string): Promise<NotificationEmailState> {
    const [address, verification] = await Promise.all([
      this.notificationEmailsRepo.findVerified(this.db, userId),
      this.notificationEmailsRepo.findVerification(this.db, userId),
    ]);
    return toState(address, verification);
  }

  async request(
    ctx: RequestContext,
    body: NotificationEmailRequest,
  ): Promise<NotificationEmailState> {
    const userId = ctx.actor!.userId;

    return this.db.transaction().execute(async (tx) => {
      const user = await this.usersRepo.findForUpdateWithStatus(tx, userId);
      assertActiveUser(user);

      const currentAddress = await this.notificationEmailsRepo.findVerified(tx, userId);
      const googleEmail = user!.email?.trim().toLowerCase() ?? null;
      if (body.email === googleEmail || body.email === currentAddress?.toLowerCase()) {
        throw new AppError('INVALID_STATE');
      }

      const daily = await this.limiters.emailCode.get(userId);
      if (daily && daily.consumedPoints >= RATE_LIMITS.emailCode.points) {
        const seconds = Math.max(1, Math.ceil(daily.msBeforeNext / 1000));
        throw new AppError('RATE_LIMITED', undefined, undefined, seconds);
      }

      // The pending row is deleted when the user cancels or runs out of tries, so the wait is then
      // read from the limiter instead.
      const existing = await this.notificationEmailsRepo.findVerification(tx, userId);
      const waitMs = existing
        ? existing.createdAt.getTime() + LIMITS.emailCodeResendSeconds * 1000 - Date.now()
        : ((await this.limiters.emailCodeWait.get(userId))?.msBeforeNext ?? 0);
      if (waitMs > 0) {
        const seconds = Math.min(
          LIMITS.emailCodeResendSeconds,
          Math.max(1, Math.ceil(waitMs / 1000)),
        );
        throw new AppError('RATE_LIMITED', undefined, undefined, seconds);
      }

      const verificationId = randomUUID();
      const verification = await this.notificationEmailsRepo.replaceVerification(tx, {
        id: verificationId,
        userId,
        email: body.email,
        ttlMinutes: LIMITS.emailCodeTtlMinutes,
      });
      await this.outboxRepo.enqueue(tx, 'EMAIL_ADDRESS_CODE', { verificationId });
      await this.limiters.emailCodeWait.set(
        userId,
        RATE_LIMITS.emailCodeWait.points,
        RATE_LIMITS.emailCodeWait.duration,
      );

      return toState(currentAddress, verification);
    });
  }

  async verify(
    ctx: RequestContext,
    body: NotificationEmailVerify,
  ): Promise<NotificationEmailState> {
    const userId = ctx.actor!.userId;

    // Return the outcome from the transaction instead of throwing inside it, so wrong-attempt
    // increments always commit.
    const outcome = await this.db.transaction().execute<VerifyOutcome>(async (tx) => {
      const user = await this.usersRepo.findForUpdateWithStatus(tx, userId);
      assertActiveUser(user);

      const verification = await this.notificationEmailsRepo.findVerification(tx, userId);
      if (!verification) {
        return { ok: false, expired: true };
      }

      if (verification.expiresAt.getTime() <= Date.now()) {
        await this.notificationEmailsRepo.deleteVerification(tx, userId);
        return { ok: false, expired: true };
      }

      // Checked before the code itself, so that a right guess past the limit is refused too.
      const guesses = await this.limiters.emailCodeGuess.get(userId);
      if (guesses && guesses.consumedPoints >= RATE_LIMITS.emailCodeGuess.points) {
        const seconds = Math.max(1, Math.ceil(guesses.msBeforeNext / 1000));
        throw new AppError('RATE_LIMITED', undefined, undefined, seconds);
      }

      if (!this.codes.matches(verification.id, body.code)) {
        await this.limiters.emailCodeGuess.penalty(userId, 1);
        const attempts = await this.notificationEmailsRepo.countWrongAttempt(tx, verification.id);
        const attemptsLeft = LIMITS.emailCodeMaxAttempts - attempts;
        if (attemptsLeft <= 0) {
          await this.notificationEmailsRepo.deleteVerification(tx, userId);
          return { ok: false, expired: true };
        }
        return { ok: false, attemptsLeft };
      }

      await this.notificationEmailsRepo.setVerified(tx, userId, verification.email);
      await this.notificationEmailsRepo.deleteVerification(tx, userId);
      await this.accessLogsRepo.insert(tx, ctx, 'PROFILE_UPDATED', {
        targetId: userId,
        metadata: { fields: ['notificationEmail'] },
      });
      return { ok: true, state: { address: verification.email, pending: null } };
    });

    if (outcome.ok) {
      // The address is theirs, so they may change it again straight away.
      await this.limiters.emailCodeWait.delete(userId);
      return outcome.state;
    }
    if ('expired' in outcome) {
      throw new AppError('EMAIL_CODE_EXPIRED');
    }
    throw new AppError('EMAIL_CODE_INVALID', { attemptsLeft: outcome.attemptsLeft });
  }

  async remove(ctx: RequestContext): Promise<NotificationEmailState> {
    const userId = ctx.actor!.userId;

    return this.db.transaction().execute(async (tx) => {
      const user = await this.usersRepo.findForUpdateWithStatus(tx, userId);
      assertActiveUser(user);

      const deleted = await this.notificationEmailsRepo.deleteVerified(tx, userId);
      await this.notificationEmailsRepo.deleteVerification(tx, userId);

      if (deleted) {
        await this.accessLogsRepo.insert(tx, ctx, 'PROFILE_UPDATED', {
          targetId: userId,
          metadata: { fields: ['notificationEmail'] },
        });
      }

      return { address: null, pending: null };
    });
  }
}
