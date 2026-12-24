import { Module, type DynamicModule } from '@nestjs/common';
import { DataModule, type DataModuleOptions } from '../data/data.module.ts';
import { AnnouncementsService } from './announcements.service.ts';
import { AuthService } from './auth.service.ts';
import { ContactService } from './contact.service.ts';
import { EmailPreferencesService } from './email-preferences.service.ts';
import { ErasureService } from './erasure.service.ts';
import { ExportService } from './export.service.ts';
import { HealthService } from './health.service.ts';
import { ImagesService } from './images.service.ts';
import { ItemsService } from './items.service.ts';
import { JobsService } from './jobs.service.ts';
import { MetaService } from './meta.service.ts';
import { ModerationService } from './moderation.service.ts';
import { NotificationEmailService } from './notification-email.service.ts';
import { NotificationsService } from './notifications.service.ts';
import { OutboxService } from './outbox.service.ts';
import { ProfileService } from './profile.service.ts';
import { PurgeService } from './purge.service.ts';
import { ReportsService } from './reports.service.ts';
import { SearchService } from './search.service.ts';
import { StartupChecksService } from './startup.service.ts';
import { TakedownsService } from './takedowns.service.ts';
import { UploadsService } from './uploads.service.ts';

const SERVICES = [
  AnnouncementsService,
  AuthService,
  ContactService,
  EmailPreferencesService,
  ErasureService,
  ExportService,
  HealthService,
  ImagesService,
  ItemsService,
  JobsService,
  MetaService,
  ModerationService,
  NotificationEmailService,
  NotificationsService,
  OutboxService,
  ProfileService,
  PurgeService,
  ReportsService,
  SearchService,
  StartupChecksService,
  TakedownsService,
  UploadsService,
];

const servicesModuleCache = new Map<string, DynamicModule>();

/**
 * Business layer module. Imports DataModule and exports only services so the presentation layer
 * can never inject repositories or external adapters directly.
 */
@Module({})
export class ServicesModule {
  static forRoot(options: DataModuleOptions): DynamicModule {
    const cached = servicesModuleCache.get(options.databaseRole);
    if (cached) return cached;

    const dynamicModule: DynamicModule = {
      module: ServicesModule,
      imports: [DataModule.forRoot(options)],
      providers: [...SERVICES],
      exports: [...SERVICES],
    };
    servicesModuleCache.set(options.databaseRole, dynamicModule);
    return dynamicModule;
  }
}
