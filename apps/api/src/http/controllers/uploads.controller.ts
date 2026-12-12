import {
  UploadIdParamsSchema,
  UploadSlotsRequestSchema,
  type UploadIdParams,
  type UploadSlotsRequest,
  type UploadSlotsResponse,
} from '@chula-marketplace/shared';
import { Body, Controller, Delete, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { RequestContext } from '../../common/request-context.ts';
import { UploadsService } from '../../services/uploads.service.ts';
import { Auth, Ctx, RateBucket } from '../decorators.ts';
import { zodOpenApi } from '../swagger.ts';
import { zod } from '../zod.pipe.ts';

@ApiTags('Uploads')
@ApiSecurity('session')
@Controller('uploads')
export class UploadsController {
  constructor(private readonly uploadsService: UploadsService) {}

  @Post()
  @HttpCode(200)
  @Auth('user')
  @RateBucket('uploads')
  @ApiOperation({ summary: 'Issue 1-3 presigned POST upload slots into the private uploads bucket' })
  @ApiBody({ schema: zodOpenApi(UploadSlotsRequestSchema) })
  issueSlots(
    @Ctx() ctx: RequestContext,
    @Body(zod(UploadSlotsRequestSchema)) body: UploadSlotsRequest,
  ): Promise<UploadSlotsResponse> {
    return this.uploadsService.issueSlots(ctx, body);
  }

  @Delete(':uploadId')
  @HttpCode(204)
  @Auth('user')
  @ApiOperation({ summary: 'Discard an unpublished upload belonging to the current user' })
  @ApiParam({ name: 'uploadId', schema: { type: 'string', format: 'uuid' } })
  discardUpload(
    @Ctx() ctx: RequestContext,
    @Param(zod(UploadIdParamsSchema)) { uploadId }: UploadIdParams,
  ): Promise<void> {
    return this.uploadsService.discardUpload(ctx, uploadId);
  }
}
