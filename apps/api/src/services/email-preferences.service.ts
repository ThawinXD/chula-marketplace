import type { Db } from '@chula-marketplace/db';
import {
  EMAIL_CATEGORY_PREFERENCE,
  type EmailPreferences,
  type EmailPreferencesPatch,
  type EmailUnsubscribeRequest,
} from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import { AppError } from '../common/app-error.ts';
import type { RequestContext } from '../common/request-context.ts';
import { DB, PINO_LOGGER } from '../common/tokens.ts';
import { EmailUnsubscribeLinks } from '../data/adapters/email-unsubscribe.ts';
import { AccessLogsRepository } from '../data/repositories/access-logs.repository.ts';
import { UsersRepository } from '../data/repositories/users.repository.ts';
import { assertActiveUser } from './user-assertions.ts';

/** Which optional emails a user gets: changed in the account settings or by an unsubscribe link. */
@Injectable()
export class EmailPreferencesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(PINO_LOGGER) private readonly logger: Logger,
    private readonly usersRepo: UsersRepository,
    private readonly accessLogsRepo: AccessLogsRepository,
    private readonly unsubscribeLinks: EmailUnsubscribeLinks,
  ) {}

  /** PATCH /me/email-preferences: sets only the given preferences, logged like a profile update. */
  async update(
    ctx: RequestContext,
    patch: EmailPreferencesPatch,
  ): Promise<{ emailPreferences: EmailPreferences }> {
    const userId = ctx.actor!.userId;
    const fields = (['expiryReminders', 'moderationNotices'] as const).filter(
      (key) => patch[key] !== undefined,
    );

    const emailPreferences = await this.db.transaction().execute(async (tx) => {
      const user = await this.usersRepo.findForUpdateWithStatus(tx, userId);
      assertActiveUser(user);
      const updated = await this.usersRepo.updateEmailPreferences(tx, userId, patch);
      if (!updated) throw new AppError('UNAUTHENTICATED');
      await this.accessLogsRepo.insert(tx, ctx, 'PROFILE_UPDATED', {
        targetId: userId,
        metadata: { fields: fields.map((f) => `emailPreferences.${f}`) },
      });
      return updated;
    });

    return { emailPreferences };
  }

  /**
   * POST /email/unsubscribe: turns one category off for the user the signed link was made for.
   * A wrong token is FORBIDDEN. A right token for an account that no longer exists succeeds without
   * doing anything, so the response never says whether an account exists. Repeating it is harmless.
   */
  async unsubscribe(req: EmailUnsubscribeRequest): Promise<void> {
    if (!this.unsubscribeLinks.verify(req.userId, req.category, req.token)) {
      throw new AppError('FORBIDDEN');
    }
    const preference = EMAIL_CATEGORY_PREFERENCE[req.category];
    const updated = await this.usersRepo.updateEmailPreferences(this.db, req.userId, {
      [preference]: false,
    });
    this.logger.info(
      { userId: req.userId, category: req.category, found: updated !== null },
      'Email category unsubscribed by link',
    );
  }
}
