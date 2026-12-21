import {
  AdminAccessLogsQuerySchema,
  AdminAnnouncementsQuerySchema,
  AdminBanRequestSchema,
  AdminItemsQuerySchema,
  AdminLegalHoldRequestSchema,
  AdminRemoveRequestSchema,
  AdminReportsQuerySchema,
  AdminResetProfileRequestSchema,
  AdminTakedownsQuerySchema,
  AdminUsersQuerySchema,
  AnnouncementPatchRequestSchema,
  AnnouncementRequestSchema,
  IdParamsSchema,
  TakedownCreateRequestSchema,
  TakedownDecisionRequestSchema,
  type AdminAccessLogEntry,
  type AdminAccessLogsQuery,
  type AdminAnnouncement,
  type AdminAnnouncementsQuery,
  type AdminBanRequest,
  type AdminDecidedReportItem,
  type AdminItemDetail,
  type AdminItemSummary,
  type AdminItemsQuery,
  type AdminLegalHoldRequest,
  type AdminOpenReportGroup,
  type AdminRemoveRequest,
  type AdminReportsQuery,
  type AdminResetProfileRequest,
  type AdminTakedownsQuery,
  type AdminUser,
  type AdminUserDetail,
  type AdminUsersQuery,
  type AnnouncementPatchRequest,
  type AnnouncementRequest,
  type IdParams,
  type TakedownCreateRequest,
  type TakedownDecisionRequest,
  type TakedownRequestItem,
} from '@chula-marketplace/shared';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { RequestContext } from '../../common/request-context.ts';
import { AnnouncementsService } from '../../services/announcements.service.ts';
import { ModerationService } from '../../services/moderation.service.ts';
import { TakedownsService } from '../../services/takedowns.service.ts';
import { Auth, Ctx } from '../decorators.ts';
import { ApiZodQuery, zodOpenApi } from '../swagger.ts';
import { zod } from '../zod.pipe.ts';

@ApiTags('Admin')
@ApiSecurity('session')
@Auth('admin')
@Controller('admin')
export class AdminController {
  constructor(
    private readonly moderationService: ModerationService,
    private readonly takedownsService: TakedownsService,
    private readonly announcementsService: AnnouncementsService,
  ) {}

  @Get('reports')
  @Auth('admin')
  @ApiOperation({ summary: 'Review queue: OPEN reports grouped by listing or DECIDED reports from last 90 days' })
  @ApiZodQuery(AdminReportsQuerySchema, { status: 'OPEN (default) or DECIDED' })
  listReports(
    @Query(zod(AdminReportsQuerySchema)) { status }: AdminReportsQuery,
  ): Promise<{ open?: AdminOpenReportGroup[]; decided?: AdminDecidedReportItem[] }> {
    return this.moderationService.listReports(status);
  }

  @Get('items')
  @Auth('admin')
  @ApiOperation({ summary: 'Search all listings still in PostgreSQL by title or exact UUID, phase, and legal hold' })
  @ApiZodQuery(AdminItemsQuerySchema, {
    q: 'Substring match on title or exact listing UUID',
    phase: 'Filter by derived lifecycle phase',
    held: 'Filter by legal hold status (true/false)',
  })
  listItems(
    @Query(zod(AdminItemsQuerySchema)) query: AdminItemsQuery,
  ): Promise<{ items: AdminItemSummary[] }> {
    return this.moderationService.listItems(query);
  }

  @Get('items/:id')
  @Auth('admin')
  @ApiOperation({ summary: 'Admin listing detail in any phase, with reports, images, contact links, and hold info' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  getItem(@Param(zod(IdParamsSchema)) { id }: IdParams): Promise<AdminItemDetail> {
    return this.moderationService.getItem(id);
  }

  @Post('items/:id/restore')
  @HttpCode(200)
  @Auth('admin')
  @ApiOperation({ summary: 'Restore an UNDER_REVIEW listing to ACTIVE and dismiss its open reports' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  restoreItem(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
  ): Promise<{ ok: true }> {
    return this.moderationService.restoreItem(ctx, id);
  }

  @Post('items/:id/remove')
  @HttpCode(200)
  @Auth('admin')
  @ApiOperation({ summary: 'Remove a listing by admin with a required reason, uphold open reports, and purge images unless held' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({ schema: zodOpenApi(AdminRemoveRequestSchema) })
  removeItem(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
    @Body(zod(AdminRemoveRequestSchema)) { reason, legalHold }: AdminRemoveRequest,
  ): Promise<{ ok: true }> {
    return this.moderationService.removeItem(ctx, id, reason, { legalHold });
  }

  @Post('items/:id/legal-hold')
  @HttpCode(200)
  @Auth('admin')
  @ApiOperation({ summary: 'Set or release a legal hold on a listing; releasing on an ended listing clears contacts and queues image purge' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({ schema: zodOpenApi(AdminLegalHoldRequestSchema) })
  setLegalHold(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
    @Body(zod(AdminLegalHoldRequestSchema)) body: AdminLegalHoldRequest,
  ): Promise<{ ok: true }> {
    return this.moderationService.setLegalHold(ctx, id, body);
  }

  @Get('users')
  @Auth('admin')
  @ApiOperation({ summary: 'List users by public/custom name or exact UUID (strict AdminUser projection without email or Google name/avatar)' })
  @ApiZodQuery(AdminUsersQuerySchema, {
    q: 'Substring match on customName/publicName or exact user UUID',
    status: 'Filter by account status (ACTIVE, BANNED, DELETED)',
  })
  listUsers(
    @Query(zod(AdminUsersQuerySchema)) query: AdminUsersQuery,
  ): Promise<{ users: AdminUser[] }> {
    return this.moderationService.listUsers(query);
  }

  @Get('users/:id')
  @Auth('admin')
  @ApiOperation({ summary: 'Inspect one AdminUser with their listings' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  getUser(@Param(zod(IdParamsSchema)) { id }: IdParams): Promise<AdminUserDetail> {
    return this.moderationService.getUser(id);
  }

  @Post('users/:id/ban')
  @HttpCode(200)
  @Auth('admin')
  @ApiOperation({ summary: 'Ban a user, revoke sessions, optionally place BAN_REVIEW legal holds on all listings, and remove live listings' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({ schema: zodOpenApi(AdminBanRequestSchema) })
  banUser(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
    @Body(zod(AdminBanRequestSchema)) body: AdminBanRequest,
  ): Promise<{ ok: true; removedItemIds: string[] }> {
    return this.moderationService.banUser(ctx, id, body);
  }

  @Post('users/:id/reset-profile')
  @HttpCode(200)
  @Auth('admin')
  @ApiOperation({ summary: 'Clear a user custom name and purge their uploaded profile photo' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({ schema: zodOpenApi(AdminResetProfileRequestSchema) })
  resetUserProfile(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
    @Body(zod(AdminResetProfileRequestSchema)) { reason }: AdminResetProfileRequest,
  ): Promise<{ ok: true; liveItemIds: string[] }> {
    return this.moderationService.resetUserProfile(ctx, id, reason);
  }

  @Get('takedowns')
  @Auth('admin')
  @ApiOperation({ summary: 'List notice-and-takedown register entries (PENDING or DECIDED)' })
  @ApiZodQuery(AdminTakedownsQuerySchema, { status: 'PENDING (default) or DECIDED' })
  listTakedowns(
    @Query(zod(AdminTakedownsQuerySchema)) { status }: AdminTakedownsQuery,
  ): Promise<{ takedowns: TakedownRequestItem[] }> {
    return this.takedownsService.list(status);
  }

  @Post('takedowns')
  @HttpCode(201)
  @Auth('admin')
  @ApiOperation({ summary: 'Record a notice-and-takedown request as PENDING (snapshots item title; rejects PII in reference)' })
  @ApiBody({ schema: zodOpenApi(TakedownCreateRequestSchema) })
  createTakedown(
    @Ctx() ctx: RequestContext,
    @Body(zod(TakedownCreateRequestSchema)) body: TakedownCreateRequest,
  ): Promise<TakedownRequestItem> {
    return this.takedownsService.create(ctx, body);
  }

  @Post('takedowns/:id/decision')
  @HttpCode(200)
  @Auth('admin')
  @ApiOperation({ summary: 'Decide a pending takedown request once: REMOVE (LEGAL_TAKEDOWN) or REJECT with rejectReason' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({ schema: zodOpenApi(TakedownDecisionRequestSchema) })
  decideTakedown(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
    @Body(zod(TakedownDecisionRequestSchema)) body: TakedownDecisionRequest,
  ): Promise<TakedownRequestItem> {
    return this.takedownsService.decide(ctx, id, body);
  }

  @Get('announcements')
  @Auth('admin')
  @ApiOperation({ summary: 'List site announcements (current = live/scheduled, ended = last 90 days)' })
  @ApiZodQuery(AdminAnnouncementsQuerySchema, { tab: 'current (default) or ended' })
  listAnnouncements(
    @Query(zod(AdminAnnouncementsQuerySchema)) { tab }: AdminAnnouncementsQuery,
  ): Promise<{ announcements: AdminAnnouncement[] }> {
    return this.announcementsService.listAdmin(tab);
  }

  @Post('announcements')
  @HttpCode(201)
  @Auth('admin')
  @ApiOperation({ summary: 'Create a site-wide announcement (409 ANNOUNCEMENT_OVERLAP if window overlaps another)' })
  @ApiBody({ schema: zodOpenApi(AnnouncementRequestSchema) })
  createAnnouncement(
    @Ctx() ctx: RequestContext,
    @Body(zod(AnnouncementRequestSchema)) body: AnnouncementRequest,
  ): Promise<AdminAnnouncement> {
    return this.announcementsService.create(ctx, body);
  }

  @Patch('announcements/:id')
  @Auth('admin')
  @ApiOperation({ summary: 'Edit a scheduled announcement (409 INVALID_STATE once started)' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({ schema: zodOpenApi(AnnouncementPatchRequestSchema) })
  updateAnnouncement(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
    @Body(zod(AnnouncementPatchRequestSchema)) body: AnnouncementPatchRequest,
  ): Promise<AdminAnnouncement> {
    return this.announcementsService.update(ctx, id, body);
  }

  @Post('announcements/:id/end')
  @HttpCode(200)
  @Auth('admin')
  @ApiOperation({ summary: 'Stop a live announcement now or cancel a scheduled one' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  endAnnouncement(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
  ): Promise<AdminAnnouncement> {
    return this.announcementsService.end(ctx, id);
  }

  @Get('access-logs')
  @Auth('admin')
  @ApiOperation({ summary: 'Query Computer Crime Act / audit access logs (requires purpose and <= 31 day range; logs ADMIN_LOG_ACCESSED)' })
  @ApiZodQuery(AdminAccessLogsQuerySchema, {
    actorId: 'Filter by actor UUID',
    targetId: 'Filter by target UUID',
    eventType: 'Filter by event type (e.g. CONTACT_VIEWED)',
    from: 'Start ISO-8601 datetime with offset (required)',
    to: 'End ISO-8601 datetime with offset (required, at most 31 days after from)',
    purpose: 'Required audit justification for accessing logs',
    limit: 'Maximum rows to return (1-200, default 100)',
  })
  queryAccessLogs(
    @Ctx() ctx: RequestContext,
    @Query(zod(AdminAccessLogsQuerySchema)) query: AdminAccessLogsQuery,
  ): Promise<{ logs: AdminAccessLogEntry[] }> {
    return this.moderationService.queryAccessLogs(ctx, query);
  }
}
