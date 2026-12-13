import type { HealthResponse } from '@chula-marketplace/shared';
import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthService } from '../../services/health.service.ts';
import { Auth, SkipGlobalRateLimit } from '../decorators.ts';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @Auth('public')
  @SkipGlobalRateLimit()
  @ApiOperation({ summary: 'Component status, outbox/purge queue depths, and disk usage' })
  getHealth(): Promise<HealthResponse> {
    return this.healthService.getHealth();
  }
}
