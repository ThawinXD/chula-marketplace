import {
  IdParamsSchema,
  SellerItemsQuerySchema,
  type IdParams,
  type MeResponse,
  type PolicyAckResponse,
  type Quota,
  type SellerItem,
  type SellerItemsQuery,
  type SessionInfo,
} from '@chula-marketplace/shared';
import { Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { RequestContext } from '../../common/request-context.ts';
import { AuthService } from '../../services/auth.service.ts';
import { ItemsService } from '../../services/items.service.ts';
import { Auth, Ctx, PolicyExempt } from '../decorators.ts';
import { ApiZodQuery } from '../swagger.ts';
import { zod } from '../zod.pipe.ts';

@ApiTags('Me')
@ApiSecurity('session')
@Controller('me')
export class MeController {
  constructor(
    private readonly authService: AuthService,
    private readonly itemsService: ItemsService,
  ) {}

  @Get()
  @Auth('user')
  @PolicyExempt()
  @ApiOperation({ summary: 'Current user profile, active listing quota, and policy acknowledgement status' })
  getMe(@Ctx() ctx: RequestContext): Promise<MeResponse> {
    return this.authService.getMe(ctx);
  }

  @Post('policy-acks')
  @HttpCode(200)
  @Auth('user')
  @PolicyExempt()
  @ApiOperation({ summary: 'Record acknowledgement of the current Terms of Service and Privacy Notice versions' })
  acknowledgePolicies(@Ctx() ctx: RequestContext): Promise<PolicyAckResponse> {
    return this.authService.acknowledgePolicies(ctx);
  }

  @Get('items')
  @Auth('user')
  @ApiOperation({ summary: 'Seller dashboard listings filtered by tab (live, expired, ended) with quota' })
  @ApiZodQuery(SellerItemsQuerySchema, {
    tab: 'Seller listing bucket (live, expired, or ended)',
  })
  listMyItems(
    @Ctx() ctx: RequestContext,
    @Query(zod(SellerItemsQuerySchema)) { tab }: SellerItemsQuery,
  ): Promise<{ items: SellerItem[]; quota: Quota }> {
    return this.itemsService.listMine(ctx, tab);
  }

  @Get('items/:id')
  @Auth('user')
  @ApiOperation({ summary: 'Seller detail for an owned listing in any phase, including contact links' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  getMyItem(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
  ): Promise<SellerItem> {
    return this.itemsService.getMine(ctx, id);
  }

  @Get('sessions')
  @Auth('user')
  @ApiOperation({ summary: 'List active sessions for the current user' })
  async listSessions(@Ctx() ctx: RequestContext): Promise<{ sessions: SessionInfo[] }> {
    const sessions = await this.authService.listSessions(ctx);
    return { sessions };
  }

  @Delete('sessions')
  @HttpCode(204)
  @Auth('user')
  @ApiOperation({ summary: 'Revoke all sessions except the current one' })
  revokeOtherSessions(@Ctx() ctx: RequestContext): Promise<void> {
    return this.authService.revokeOtherSessions(ctx);
  }

  @Delete('sessions/:id')
  @HttpCode(204)
  @Auth('user')
  @ApiOperation({ summary: 'Revoke one owned session by ID' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  revokeSession(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
  ): Promise<void> {
    return this.authService.revokeSession(ctx, id);
  }
}
