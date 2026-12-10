import { USER_RATE_BUCKETS } from '@chula-marketplace/shared';
import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyReply } from 'fastify';
import type { Limiters } from '../../common/limiters.ts';
import { LIMITERS } from '../../common/tokens.ts';
import { RateBucket } from '../decorators.ts';
import type { ApiRequest } from '../request.types.ts';
import { consumeRateLimit } from './ip-rate-limit.guard.ts';

/**
 * Step 6 of the request pipeline: enforces per-user rate limit buckets once the session is resolved.
 * Skips the `contact` bucket because ContactService decides whether a reveal counts.
 */
@Injectable()
export class UserRateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(LIMITERS) private readonly limiters: Limiters,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const bucket = this.reflector.get(RateBucket, context.getHandler());
    if (!bucket || !USER_RATE_BUCKETS.has(bucket) || bucket === 'contact') {
      return true;
    }

    const http = context.switchToHttp();
    const req = http.getRequest<ApiRequest>();
    const reply = http.getResponse<FastifyReply>();
    if (!req.actor) {
      return true;
    }

    await consumeRateLimit(this.limiters[bucket], req.actor.userId, reply);
    return true;
  }
}
