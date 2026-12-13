import 'reflect-metadata';
import type { ExecutionContext } from '@nestjs/common';
import { MODULE_METADATA } from '@nestjs/common/constants.js';
import { APP_GUARD, Reflector } from '@nestjs/core';
import type { FastifyReply } from 'fastify';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../common/app-error.ts';
import type { Config } from '../../common/config.ts';
import { createLimiters } from '../../common/limiters.ts';
import { Auth, RateBucket, SkipGlobalRateLimit } from '../decorators.ts';
import { HttpModule } from '../http.module.ts';
import type { ApiRequest } from '../request.types.ts';
import { ClientContextGuard } from './client-context.guard.ts';
import { InternalAuthGuard } from './internal-auth.guard.ts';
import { IpRateLimitGuard } from './ip-rate-limit.guard.ts';
import { PolicyGateGuard } from './policy-gate.guard.ts';
import { UserRateLimitGuard } from './user-rate-limit.guard.ts';

function mockHttpContext(
  headers: Record<string, string | string[] | undefined>,
  handler: (...args: unknown[]) => unknown = () => undefined,
  cls: new (...args: unknown[]) => unknown = class DummyController {},
): { context: ExecutionContext; req: ApiRequest; replyHeaders: Record<string, string> } {
  const req = { headers } as unknown as ApiRequest;
  const replyHeaders: Record<string, string> = {};
  const reply = {
    header(name: string, value: string) {
      replyHeaders[name] = value;
      return reply;
    },
  } as unknown as FastifyReply;

  const context = {
    getHandler: () => handler,
    getClass: () => cls,
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => reply,
    }),
  } as unknown as ExecutionContext;

  return { context, req, replyHeaders };
}

describe('HTTP guards', () => {
  it('validates X-Client-IP and clears invalid IPs instead of failing DB INET inserts', () => {
    const guard = new ClientContextGuard();

    const validV4 = mockHttpContext({
      'x-client-ip': '203.0.113.42',
      'x-client-ua': 'TestUA',
      'x-client-country': 'TH',
    });
    expect(guard.canActivate(validV4.context)).toBe(true);
    expect(validV4.req.client).toEqual({ ip: '203.0.113.42', ua: 'TestUA', country: 'TH' });

    const validV6 = mockHttpContext({ 'x-client-ip': '2001:db8::1' });
    expect(guard.canActivate(validV6.context)).toBe(true);
    expect(validV6.req.client?.ip).toBe('2001:db8::1');

    for (const badIp of ['not-an-ip', '203.0.113.1, 198.51.100.2', '203.0.113.1:8080', '']) {
      const invalid = mockHttpContext({ 'x-client-ip': badIp, 'x-client-ua': 'UA' });
      expect(guard.canActivate(invalid.context)).toBe(true);
      expect(invalid.req.client).toBeNull();
    }
  });

  it('matches rotated internal tokens across arbitrary lengths in constant time', () => {
    const guard = new InternalAuthGuard({
      INTERNAL_API_TOKENS: ['short', 'much-longer-rotated-token-value'],
    } as Config);

    expect(guard.canActivate(mockHttpContext({ 'x-internal-token': 'short' }).context)).toBe(true);
    expect(
      guard.canActivate(
        mockHttpContext({ 'x-internal-token': 'much-longer-rotated-token-value' }).context,
      ),
    ).toBe(true);

    for (const bad of ['wrong', 'much-longer-rotated-token-valux', '']) {
      expect(() =>
        guard.canActivate(mockHttpContext({ 'x-internal-token': bad }).context),
      ).toThrowError(AppError);
    }
  });

  it('skips the global rate limit on @SkipGlobalRateLimit routes while enforcing it elsewhere', async () => {
    class TestCtrl {
      @Auth('public')
      @SkipGlobalRateLimit()
      health(this: void) {}

      @Auth('public')
      @RateBucket('search')
      normal(this: void) {}
    }

    const limiters = createLimiters();
    const guard = new IpRateLimitGuard(new Reflector(), limiters);

    // Exhaust the global bucket
    await limiters.global.consume('all', limiters.global.points);

    const normalHandler = Object.getOwnPropertyDescriptor(TestCtrl.prototype, 'normal')?.value as (
      ...args: unknown[]
    ) => unknown;
    const healthHandler = Object.getOwnPropertyDescriptor(TestCtrl.prototype, 'health')?.value as (
      ...args: unknown[]
    ) => unknown;

    const normalCtx = mockHttpContext(
      { 'x-client-ip': '203.0.113.10' },
      normalHandler,
      TestCtrl,
    );
    await expect(guard.canActivate(normalCtx.context)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });

    const healthCtx = mockHttpContext(
      { 'x-client-ip': '203.0.113.10' },
      healthHandler,
      TestCtrl,
    );
    await expect(guard.canActivate(healthCtx.context)).resolves.toBe(true);
  });

  it('registers PolicyGateGuard before UserRateLimitGuard in HttpModule', () => {
    const providers = Reflect.getMetadata(MODULE_METADATA.PROVIDERS, HttpModule) as Array<{
      provide?: unknown;
      useExisting?: unknown;
    }>;
    const guardOrder = providers
      .filter((p) => typeof p === 'object' && p !== null && p.provide === APP_GUARD)
      .map((p) => p.useExisting);

    const policyIdx = guardOrder.indexOf(PolicyGateGuard);
    const userRateIdx = guardOrder.indexOf(UserRateLimitGuard);
    expect(policyIdx).toBeGreaterThan(-1);
    expect(userRateIdx).toBeGreaterThan(-1);
    expect(policyIdx).toBeLessThan(userRateIdx);
  });
});
