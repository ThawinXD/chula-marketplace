import type { UserStatus } from '@chula-marketplace/shared';
import { AppError } from '../common/app-error.ts';

/**
 * Verifies a user row locked inside a transaction is still ACTIVE, preventing concurrent
 * bans or account erasures from being bypassed by in-flight mutations.
 */
export function assertActiveUser(user: { status: UserStatus } | null): void {
  if (!user || user.status === 'DELETED') {
    throw new AppError('UNAUTHENTICATED');
  }
  if (user.status === 'BANNED') {
    throw new AppError('ACCOUNT_BANNED');
  }
}
