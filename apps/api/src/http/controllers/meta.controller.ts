import type { MetaResponse } from '@chula-marketplace/shared';
import { Controller, Get } from '@nestjs/common';
import { MetaService } from '../../services/meta.service.ts';
import { Auth } from '../decorators.ts';

@Controller('meta')
export class MetaController {
  constructor(private readonly metaService: MetaService) {}

  @Get()
  @Auth('public')
  getMeta(): Promise<MetaResponse> {
    return this.metaService.getMeta();
  }
}
