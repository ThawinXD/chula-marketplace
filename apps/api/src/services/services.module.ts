import { Module, type DynamicModule } from '@nestjs/common';
import { DataModule, type DataModuleOptions } from '../data/data.module.ts';
import { AnnouncementsService } from './announcements.service.ts';
import { AuthService } from './auth.service.ts';
import { HealthService } from './health.service.ts';
import { MetaService } from './meta.service.ts';
import { StartupChecksService } from './startup.service.ts';

const SERVICES = [
  AnnouncementsService,
  AuthService,
  HealthService,
  MetaService,
  StartupChecksService,
];

/**
 * Business layer module. Imports DataModule and exports only services so the presentation layer
 * can never inject repositories or external adapters directly.
 */
@Module({})
export class ServicesModule {
  static forRoot(options: DataModuleOptions): DynamicModule {
    return {
      module: ServicesModule,
      imports: [DataModule.forRoot(options)],
      providers: [...SERVICES],
      exports: [...SERVICES],
    };
  }
}
