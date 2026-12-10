import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../../common/app-error.ts';
import { AuthService } from '../../services/auth.service.ts';
import { Auth, PolicyExemptMeta } from '../decorators.ts';
import type { ApiRequest } from '../request.types.ts';

/**
 * Step 7 of the request pipeline: blocks authenticated routes with 403 POLICY_ACK_REQUIRED
 * until the user has acknowledged the current Terms of Service and Privacy Notice versions,
 * unless the route carries @PolicyExempt().
 */
@Injectable()
export class PolicyGateGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const authLevel = this.reflector.getAllAndOverride(Auth, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!authLevel || authLevel === 'public') {
      return true;
    }

    const exempt = this.reflector.getAllAndOverride(PolicyExemptMeta, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (exempt) {
      return true;
    }

    const req = context.switchToHttp().getRequest<ApiRequest>();
    if (!req.actor) {
      return true;
    }

    const needsAck = await this.authService.needsPolicyAck(req.actor.userId);
    if (needsAck) {
      throw new AppError('POLICY_ACK_REQUIRED');
    }
    return true;
  }
}
