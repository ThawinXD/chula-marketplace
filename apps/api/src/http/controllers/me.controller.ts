import {
  AvatarRequestSchema,
  DeleteAccountRequestSchema,
  EmailPreferencesPatchSchema,
  IdParamsSchema,
  MarkNotificationsReadRequestSchema,
  NotificationEmailRequestSchema,
  NotificationEmailVerifySchema,
  ProfileUpdateRequestSchema,
  SellerItemsQuerySchema,
  type AvatarRequest,
  type DataExportResponse,
  type DeleteAccountRequest,
  type DeleteAccountResponse,
  type EmailPreferences,
  type EmailPreferencesPatch,
  type IdParams,
  type MarkNotificationsReadRequest,
  type MarkNotificationsReadResponse,
  type MeResponse,
  type MySalesResponse,
  type NotificationEmailRequest,
  type NotificationEmailState,
  type NotificationEmailVerify,
  type NotificationsResponse,
  type PolicyAckResponse,
  type ProfileMutationResponse,
  type ProfileUpdateRequest,
  type Quota,
  type SellerItem,
  type SellerItemsQuery,
  type SessionInfo,
} from '@chula-marketplace/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import type { RequestContext } from '../../common/request-context.ts';
import { AuthService } from '../../services/auth.service.ts';
import { EmailPreferencesService } from '../../services/email-preferences.service.ts';
import { ErasureService } from '../../services/erasure.service.ts';
import { ExportService } from '../../services/export.service.ts';
import { ItemsService } from '../../services/items.service.ts';
import { NotificationEmailService } from '../../services/notification-email.service.ts';
import { NotificationsService } from '../../services/notifications.service.ts';
import { ProfileService } from '../../services/profile.service.ts';
import { Auth, Ctx, PolicyExempt, RateBucket } from '../decorators.ts';
import { ApiZodQuery, zodOpenApi } from '../swagger.ts';
import { zod } from '../zod.pipe.ts';

@ApiTags('Me')
@ApiSecurity('session')
@Controller('me')
export class MeController {
  constructor(
    private readonly authService: AuthService,
    private readonly itemsService: ItemsService,
    private readonly profileService: ProfileService,
    private readonly exportService: ExportService,
    private readonly erasureService: ErasureService,
    private readonly emailPreferencesService: EmailPreferencesService,
    private readonly notificationEmailService: NotificationEmailService,
    private readonly notificationsService: NotificationsService,
  ) {}

  @Get()
  @Auth('user')
  @PolicyExempt()
  @ApiOperation({ summary: 'Current user profile, active listing quota, and policy acknowledgement status' })
  getMe(@Ctx() ctx: RequestContext): Promise<MeResponse> {
    return this.authService.getMe(ctx);
  }

  @Patch('profile')
  @Auth('user')
  @RateBucket('profile')
  @ApiOperation({ summary: 'Update custom seller name, default dorm building, or opt-in saved contacts' })
  @ApiBody({ schema: zodOpenApi(ProfileUpdateRequestSchema) })
  updateProfile(
    @Ctx() ctx: RequestContext,
    @Body(zod(ProfileUpdateRequestSchema)) body: ProfileUpdateRequest,
  ): Promise<ProfileMutationResponse> {
    return this.profileService.updateProfile(ctx, body);
  }

  @Patch('email-preferences')
  @Auth('user')
  // Turning emails off must work before the user has accepted a new policy version.
  @PolicyExempt()
  @RateBucket('profile')
  @ApiOperation({ summary: 'Turn optional emails (expiry reminders, moderation notices) on or off' })
  @ApiBody({ schema: zodOpenApi(EmailPreferencesPatchSchema) })
  updateEmailPreferences(
    @Ctx() ctx: RequestContext,
    @Body(zod(EmailPreferencesPatchSchema)) body: EmailPreferencesPatch,
  ): Promise<{ emailPreferences: EmailPreferences }> {
    return this.emailPreferencesService.update(ctx, body);
  }

  @Post('notification-email')
  @HttpCode(200)
  @Auth('user')
  @ApiOperation({ summary: 'Request changing the email address used for listing notifications' })
  @ApiBody({ schema: zodOpenApi(NotificationEmailRequestSchema) })
  requestNotificationEmail(
    @Ctx() ctx: RequestContext,
    @Body(zod(NotificationEmailRequestSchema)) body: NotificationEmailRequest,
  ): Promise<NotificationEmailState> {
    return this.notificationEmailService.request(ctx, body);
  }

  @Post('notification-email/verify')
  @HttpCode(200)
  @Auth('user')
  @ApiOperation({ summary: 'Confirm a pending notification email address with its 6-digit code' })
  @ApiBody({ schema: zodOpenApi(NotificationEmailVerifySchema) })
  verifyNotificationEmail(
    @Ctx() ctx: RequestContext,
    @Body(zod(NotificationEmailVerifySchema)) body: NotificationEmailVerify,
  ): Promise<NotificationEmailState> {
    return this.notificationEmailService.verify(ctx, body);
  }

  @Delete('notification-email')
  @HttpCode(200)
  @Auth('user')
  @PolicyExempt()
  @ApiOperation({ summary: 'Remove the custom notification email and switch back to the Google address' })
  removeNotificationEmail(@Ctx() ctx: RequestContext): Promise<NotificationEmailState> {
    return this.notificationEmailService.remove(ctx);
  }

  @Get('notifications')
  @Auth('user')
  @PolicyExempt()
  @ApiOperation({ summary: 'List the newest notifications for the signed-in seller' })
  listNotifications(@Ctx() ctx: RequestContext): Promise<NotificationsResponse> {
    return this.notificationsService.list(ctx);
  }

  @Post('notifications/read')
  @HttpCode(200)
  @Auth('user')
  @PolicyExempt()
  @ApiOperation({ summary: 'Mark listed notifications as read for the signed-in seller' })
  @ApiBody({ schema: zodOpenApi(MarkNotificationsReadRequestSchema) })
  markNotificationsRead(
    @Ctx() ctx: RequestContext,
    @Body(zod(MarkNotificationsReadRequestSchema)) body: MarkNotificationsReadRequest,
  ): Promise<MarkNotificationsReadResponse> {
    return this.notificationsService.markRead(ctx, body);
  }

  @Put('avatar')
  @Auth('user')
  @RateBucket('profile')
  @ApiOperation({ summary: 'Set a new 256px WebP profile photo from an upload slot' })
  @ApiBody({ schema: zodOpenApi(AvatarRequestSchema) })
  setAvatar(
    @Ctx() ctx: RequestContext,
    @Body(zod(AvatarRequestSchema)) { uploadId }: AvatarRequest,
  ): Promise<ProfileMutationResponse> {
    return this.profileService.setAvatar(ctx, uploadId);
  }

  @Delete('avatar')
  @Auth('user')
  @RateBucket('profile')
  @ApiOperation({ summary: 'Remove the current profile photo and purge it from storage' })
  removeAvatar(@Ctx() ctx: RequestContext): Promise<ProfileMutationResponse> {
    return this.profileService.removeAvatar(ctx);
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

  @Get('sales')
  @Auth('user')
  @ApiOperation({ summary: "The seller's sales history: title, price and sold date of each listing they marked sold" })
  listMySales(@Ctx() ctx: RequestContext): Promise<MySalesResponse> {
    return this.itemsService.listMySales(ctx);
  }

  @Delete('sales/:id')
  @HttpCode(204)
  @Auth('user')
  @ApiOperation({ summary: "Delete one entry of the seller's own sales history" })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  deleteMySale(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
  ): Promise<void> {
    return this.itemsService.deleteMySale(ctx, id);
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

  @Get('export')
  @Auth('user')
  @PolicyExempt()
  @RateBucket('export')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Download a JSON export of all personal data on the account' })
  async exportData(
    @Ctx() ctx: RequestContext,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<DataExportResponse> {
    const { data, filename } = await this.exportService.exportUserData(ctx);
    reply.header('Content-Disposition', `attachment; filename="${filename}"`);
    return data;
  }

  @Delete()
  @HttpCode(200)
  @Auth('user')
  @PolicyExempt()
  @ApiOperation({
    summary: 'Permanently erase the current account (requires recent login within 15 minutes and confirmation text)',
  })
  @ApiBody({ schema: zodOpenApi(DeleteAccountRequestSchema) })
  deleteMyAccount(
    @Ctx() ctx: RequestContext,
    @Body(zod(DeleteAccountRequestSchema)) _body: DeleteAccountRequest,
  ): Promise<DeleteAccountResponse> {
    return this.erasureService.eraseMyAccount(ctx);
  }
}
