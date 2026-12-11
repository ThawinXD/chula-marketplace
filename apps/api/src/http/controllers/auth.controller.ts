import {
  GoogleAuthRequestSchema,
  type AuthLoginResponse,
  type GoogleAuthRequest,
} from '@chula-marketplace/shared';
import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { RequestContext } from '../../common/request-context.ts';
import { AuthService } from '../../services/auth.service.ts';
import { Auth, Ctx, PolicyExempt, RateBucket } from '../decorators.ts';
import { zodOpenApi } from '../swagger.ts';
import { zod } from '../zod.pipe.ts';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('google')
  @HttpCode(200)
  @Auth('public')
  @RateBucket('login')
  @ApiOperation({ summary: 'Exchange a Google ID token for a session (or re-authenticate before erasure)' })
  @ApiBody({ schema: zodOpenApi(GoogleAuthRequestSchema) })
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
  @ApiSecurity('session')
  @ApiOperation({ summary: 'Revoke the current session' })
  logout(@Ctx() ctx: RequestContext): Promise<void> {
    return this.authService.logout(ctx);
  }
}
