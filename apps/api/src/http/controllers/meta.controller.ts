import type { MetaResponse } from '@chula-marketplace/shared';
import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { MetaService } from '../../services/meta.service.ts';
import { Auth } from '../decorators.ts';

@ApiTags('Meta')
@Controller('meta')
export class MetaController {
  constructor(private readonly metaService: MetaService) {}

  @Get()
  @Auth('public')
  @ApiOperation({ summary: 'Active categories, dorm buildings, predefined tags, limits, and policy versions' })
  getMeta(): Promise<MetaResponse> {
    return this.metaService.getMeta();
  }
}
