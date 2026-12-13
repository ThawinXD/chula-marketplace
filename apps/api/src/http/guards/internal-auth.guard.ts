import { createHash, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { AppError } from '../../common/app-error.ts';
import type { Config } from '../../common/config.ts';
import { CONFIG } from '../../common/tokens.ts';
import type { ApiRequest } from '../request.types.ts';

function sha256Digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function constantTimeMatch(provided: string, expected: string): boolean {
  return timingSafeEqual(sha256Digest(provided), sha256Digest(expected));
}

/**
 * Step 2 of the request pipeline: requires X-Internal-Token to match one of the configured
 * INTERNAL_API_TOKENS (supports two tokens simultaneously during zero-downtime rotation).
 */
@Injectable()
export class InternalAuthGuard implements CanActivate {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<ApiRequest>();
    const raw = req.headers['x-internal-token'];
    if (typeof raw !== 'string' || raw.length === 0) {
      throw new AppError('INTERNAL_AUTH_FAILED');
    }

    let matched = false;
    for (const candidate of this.config.INTERNAL_API_TOKENS) {
      if (constantTimeMatch(raw, candidate)) {
        matched = true;
      }
    }

    if (!matched) {
      throw new AppError('INTERNAL_AUTH_FAILED');
    }
    return true;
  }
}
