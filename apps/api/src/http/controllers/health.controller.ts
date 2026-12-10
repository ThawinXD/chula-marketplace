import type { HealthResponse } from '@chula-marketplace/shared';
import { Controller, Get } from '@nestjs/common';
import { HealthService } from '../../services/health.service.ts';
import { Auth } from '../decorators.ts';

@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @Auth('public')
  getHealth(): Promise<HealthResponse> {
    return this.healthService.getHealth();
  }
}
