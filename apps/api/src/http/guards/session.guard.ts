import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../../common/app-error.ts';
import { AuthService } from '../../services/auth.service.ts';
import { Auth } from '../decorators.ts';
import type { ApiRequest } from '../request.types.ts';

const SESSION_PREFIX = 'Session ';

/**
 * Step 5 of the request pipeline: resolves the session when Authorization is present
 * and enforces the route's @Auth('public' | 'user' | 'admin') requirement.
 * Any route missing @Auth is rejected with 500 INTERNAL.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const authLevel = this.reflector.getAllAndOverride(Auth, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!authLevel) {
      throw new AppError('INTERNAL');
    }

    const req = context.switchToHttp().getRequest<ApiRequest>();
    const authHeader = req.headers['authorization'];
    if (typeof authHeader === 'string' && authHeader.startsWith(SESSION_PREFIX)) {
      const rawToken = authHeader.slice(SESSION_PREFIX.length).trim();
      req.actor = await this.authService.validateSession(rawToken, req.client?.ip ?? null);
    } else {
      req.actor = null;
    }

    if (authLevel === 'public') {
      return true;
    }

    if (!req.actor) {
      throw new AppError('UNAUTHENTICATED');
    }

    if (authLevel === 'admin' && req.actor.role !== 'ADMIN') {
      throw new AppError('FORBIDDEN');
    }

    return true;
  }
}
