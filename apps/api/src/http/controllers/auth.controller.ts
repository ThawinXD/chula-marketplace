import {
  GoogleAuthRequestSchema,
  type AuthLoginResponse,
  type GoogleAuthRequest,
} from '@chula-marketplace/shared';
import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import type { RequestContext } from '../../common/request-context.ts';
import { AuthService } from '../../services/auth.service.ts';
import { Auth, Ctx, PolicyExempt, RateBucket } from '../decorators.ts';
import { zod } from '../zod.pipe.ts';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('google')
  @HttpCode(200)
  @Auth('public')
  @RateBucket('login')
  loginWithGoogle(
    @Ctx() ctx: RequestContext,
    @Body(zod(GoogleAuthRequestSchema)) body: GoogleAuthRequest,
  ): Promise<AuthLoginResponse> {
    return this.authService.loginWithGoogle(ctx, body);
  }

  @Post('logout')
  @HttpCode(204)
  @Auth('user')
  @PolicyExempt()
  logout(@Ctx() ctx: RequestContext): Promise<void> {
    return this.authService.logout(ctx);
  }
}
