import { Module, type DynamicModule } from '@nestjs/common';
import type { Logger } from 'pino';
import type { Config } from '../common/config.ts';
import { CONFIG, DB, EMAIL_SENDER, PINO_LOGGER } from '../common/tokens.ts';
import { CloudflareAdapter } from './adapters/cloudflare.adapter.ts';
import { EmailUnsubscribeLinks } from './adapters/email-unsubscribe.ts';
import { EmailVerificationCodes } from './adapters/email-verification-code.ts';
import { ConsoleEmailSender, NoopEmailSender, type EmailSender } from './adapters/email.adapter.ts';
import { GoogleAuthAdapter } from './adapters/google-auth.adapter.ts';
import { ResendEmailSender } from './adapters/resend-email.adapter.ts';
import { SearchAdapter } from './adapters/search.adapter.ts';
import { StorageAdapter } from './adapters/storage.adapter.ts';
import { WebhookAlertAdapter } from './adapters/webhook.adapter.ts';
import { createDatabase, DatabaseLifecycle, type DatabaseRole } from './database.ts';
import { AccessLogsRepository } from './repositories/access-logs.repository.ts';
import { AnalyticsRepository } from './repositories/analytics.repository.ts';
import { AnnouncementsRepository } from './repositories/announcements.repository.ts';
import { AvatarsRepository } from './repositories/avatars.repository.ts';
import { ConsentsRepository } from './repositories/consents.repository.ts';
import { ErasuresRepository } from './repositories/erasures.repository.ts';
import { HealthRepository } from './repositories/health.repository.ts';
import { ImagesRepository } from './repositories/images.repository.ts';
import { ItemsRepository } from './repositories/items.repository.ts';
import { MaintenanceRepository } from './repositories/maintenance.repository.ts';
import { MetaRepository } from './repositories/meta.repository.ts';
import { NotificationEmailsRepository } from './repositories/notification-emails.repository.ts';
import { NotificationsRepository } from './repositories/notifications.repository.ts';
import { OutboxRepository } from './repositories/outbox.repository.ts';
import { ReportsRepository } from './repositories/reports.repository.ts';
import { SalesHistoryRepository } from './repositories/sales-history.repository.ts';
import { SessionsRepository } from './repositories/sessions.repository.ts';
import { TagsRepository } from './repositories/tags.repository.ts';
import { TakedownsRepository } from './repositories/takedowns.repository.ts';
import { UsersRepository } from './repositories/users.repository.ts';
import { ViewsRepository } from './repositories/views.repository.ts';

export interface DataModuleOptions {
  databaseRole: DatabaseRole;
}

const REPOSITORIES = [
  AccessLogsRepository,
  AnalyticsRepository,
  AnnouncementsRepository,
  AvatarsRepository,
  ConsentsRepository,
  ErasuresRepository,
  HealthRepository,
  ImagesRepository,
  ItemsRepository,
  MaintenanceRepository,
  MetaRepository,
  NotificationEmailsRepository,
  NotificationsRepository,
  OutboxRepository,
  ReportsRepository,
  SalesHistoryRepository,
  SessionsRepository,
  TagsRepository,
  TakedownsRepository,
  UsersRepository,
  ViewsRepository,
];

const ADAPTERS = [
  CloudflareAdapter,
  EmailUnsubscribeLinks,
  EmailVerificationCodes,
  GoogleAuthAdapter,
  SearchAdapter,
  StorageAdapter,
  WebhookAlertAdapter,
];

const dataModuleCache = new Map<DatabaseRole, DynamicModule>();

@Module({})
export class DataModule {
  static forRoot(options: DataModuleOptions): DynamicModule {
    const cached = dataModuleCache.get(options.databaseRole);
    if (cached) return cached;

    const dynamicModule: DynamicModule = {
      module: DataModule,
      providers: [
        {
          provide: DB,
          inject: [CONFIG, PINO_LOGGER],
          useFactory: (config: Config, logger: Logger) =>
            createDatabase(config, options.databaseRole, logger),
        },
        DatabaseLifecycle,
        {
          provide: EMAIL_SENDER,
          inject: [CONFIG, PINO_LOGGER],
          useFactory: (config: Config, logger: Logger): EmailSender => {
            switch (config.EMAIL_PROVIDER) {
              case 'noop':
                return new NoopEmailSender();
              case 'resend':
                return new ResendEmailSender(config, logger);
              case 'console':
                return new ConsoleEmailSender(logger, config.NODE_ENV === 'development');
            }
          },
        },
        ...REPOSITORIES,
        ...ADAPTERS,
      ],
      exports: [DB, EMAIL_SENDER, ...REPOSITORIES, ...ADAPTERS],
    };
    dataModuleCache.set(options.databaseRole, dynamicModule);
    return dynamicModule;
  }
}
