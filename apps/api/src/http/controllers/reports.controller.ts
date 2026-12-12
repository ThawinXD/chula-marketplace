import {
  CreateReportRequestSchema,
  IdParamsSchema,
  type CreateReportRequest,
  type IdParams,
  type ReportCreatedResponse,
} from '@chula-marketplace/shared';
import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { RequestContext } from '../../common/request-context.ts';
import { ReportsService } from '../../services/reports.service.ts';
import { Auth, Ctx, RateBucket } from '../decorators.ts';
import { zodOpenApi } from '../swagger.ts';
import { zod } from '../zod.pipe.ts';

@ApiTags('Reports')
@ApiSecurity('session')
@Controller('items')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Post(':id/reports')
  @HttpCode(201)
  @Auth('user')
  @RateBucket('reports')
  @ApiOperation({
    summary: 'Report a live listing (3 eligible reports auto-hide the listing for admin review)',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({ schema: zodOpenApi(CreateReportRequestSchema) })
  createReport(
    @Ctx() ctx: RequestContext,
    @Param(zod(IdParamsSchema)) { id }: IdParams,
    @Body(zod(CreateReportRequestSchema)) body: CreateReportRequest,
  ): Promise<ReportCreatedResponse> {
    return this.reportsService.create(ctx, id, body);
  }
}
