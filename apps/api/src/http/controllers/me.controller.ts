import {
  IdParamsSchema,
  type IdParams,
  type MeResponse,
  type PolicyAckResponse,
  type SessionInfo,
} from '@chula-marketplace/shared';
import { Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import type { RequestContext } from '../../common/request-context.ts';
import { AuthService } from '../../services/auth.service.ts';
import { Auth, Ctx, PolicyExempt } from '../decorators.ts';
import { zod } from '../zod.pipe.ts';

@Controller('me')
export class MeController {
  constructor(private readonly authService: AuthService) {}

  @Get()
  @Auth('user')
  @PolicyExempt()
  getMe(@Ctx() ctx: RequestContext): Promise<MeResponse> {
    return this.authService.getMe(ctx);
  }

  @Post('policy-acks')
  @HttpCode(200)
  @Auth('user')
  @PolicyExempt()
  acknowledgePolicies(@Ctx() ctx: RequestContext): Promise<PolicyAckResponse> {
    return this.authService.acknowledgePolicies(ctx);
  }

  @Get('sessions')
  @Auth('user')
  async listSessions(@Ctx() ctx: RequestContext): Promise<{ sessions: SessionInfo[] }> {
    const sessions = await this.authService.listSessions(ctx);
    return { sessions };
  }

  @Delete('sessions')
  @HttpCode(204)
  @Auth('user')
  revokeOtherSessions(@Ctx() ctx: RequestContext): Promise<void> {
    return this.authService.revokeOtherSessions(ctx);
  }

  @Delete('sessions/:id')
  @HttpCode(204)
  @Auth('user')
  revokeSession(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
  ): Promise<void> {
    return this.authService.revokeSession(ctx, id);
  }
}
