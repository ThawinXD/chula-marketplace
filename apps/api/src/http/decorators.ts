import type { RateBucketName } from '@chula-marketplace/shared';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RequestContext } from '../common/request-context.ts';
import type { ApiRequest } from './request.types.ts';

export type AuthLevel = 'public' | 'user' | 'admin';

/** Required on every controller route. Routes missing @Auth are refused with 500 INTERNAL. */
export const Auth = Reflector.createDecorator<AuthLevel>();

/** Declares the route's IP or per-user rate limit bucket from RATE_LIMITS. */
export const RateBucket = Reflector.createDecorator<Exclude<RateBucketName, 'global' | 'views'>>();

/** Marks authenticated routes that remain accessible before current policies are acknowledged. */
export const PolicyExemptMeta = Reflector.createDecorator<boolean>();
export const PolicyExempt = () => PolicyExemptMeta(true);

/** Exempts routes (such as Docker /v1/health probes) from the global server rate-limit bucket. */
export const SkipGlobalRateLimitMeta = Reflector.createDecorator<boolean>();
export const SkipGlobalRateLimit = () => SkipGlobalRateLimitMeta(true);

/** Extracts the plain RequestContext attached by the request guards. */
export const Ctx = createParamDecorator((_data: unknown, context: ExecutionContext): RequestContext => {
  const req = context.switchToHttp().getRequest<ApiRequest>();
  return {
    requestId: req.id,
    actor: req.actor ?? null,
    client: req.client ?? null,
  };
});
