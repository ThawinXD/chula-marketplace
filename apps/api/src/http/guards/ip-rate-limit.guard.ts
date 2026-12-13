import { IP_RATE_BUCKETS } from '@chula-marketplace/shared';
import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyReply } from 'fastify';
import type { RateLimiterMemory, RateLimiterRes } from 'rate-limiter-flexible';
import { AppError } from '../../common/app-error.ts';
import type { Limiters } from '../../common/limiters.ts';
import { LIMITERS } from '../../common/tokens.ts';
import { RateBucket, SkipGlobalRateLimitMeta } from '../decorators.ts';
import type { ApiRequest } from '../request.types.ts';

export async function consumeRateLimit(
  limiter: RateLimiterMemory,
  key: string,
  reply: FastifyReply,
): Promise<void> {
  try {
    await limiter.consume(key);
  } catch (rejection) {
    const res = rejection as RateLimiterRes;
    const retryAfterSec = Math.max(1, Math.ceil((res.msBeforeNext ?? 1000) / 1000));
    reply.header('Retry-After', String(retryAfterSec));
    throw new AppError('RATE_LIMITED');
  }
}

/**
 * Step 4 of the request pipeline: consumes the global server-protection bucket (unless
 * skipped via @SkipGlobalRateLimit) and, for non-server-render requests on IP-limited routes,
 * the route's per-IP bucket.
 */
@Injectable()
export class IpRateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(LIMITERS) private readonly limiters: Limiters,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<ApiRequest>();
    const reply = http.getResponse<FastifyReply>();

    const skipGlobal = this.reflector.getAllAndOverride(SkipGlobalRateLimitMeta, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!skipGlobal) {
      await consumeRateLimit(this.limiters.global, 'all', reply);
    }

    const bucket = this.reflector.get(RateBucket, context.getHandler());
    if (!bucket || !IP_RATE_BUCKETS.has(bucket) || !req.client) {
      return true;
    }

    await consumeRateLimit(this.limiters[bucket], req.client.ip, reply);
    return true;
  }
}
