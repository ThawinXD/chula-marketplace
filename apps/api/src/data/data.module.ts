import { Module, type DynamicModule } from '@nestjs/common';
import type { Logger } from 'pino';
import type { Config } from '../common/config.ts';
import { CONFIG, DB, EMAIL_SENDER, PINO_LOGGER } from '../common/tokens.ts';
import { CloudflareAdapter } from './adapters/cloudflare.adapter.ts';
import { ConsoleEmailSender, NoopEmailSender, type EmailSender } from './adapters/email.adapter.ts';
import { GoogleAuthAdapter } from './adapters/google-auth.adapter.ts';
import { SearchAdapter } from './adapters/search.adapter.ts';
import { StorageAdapter } from './adapters/storage.adapter.ts';
import { WebhookAlertAdapter } from './adapters/webhook.adapter.ts';
import { createDatabase, DatabaseLifecycle, type DatabaseRole } from './database.ts';
import { AccessLogsRepository } from './repositories/access-logs.repository.ts';
import { AnnouncementsRepository } from './repositories/announcements.repository.ts';
import { ConsentsRepository } from './repositories/consents.repository.ts';
import { HealthRepository } from './repositories/health.repository.ts';
import { ItemsRepository } from './repositories/items.repository.ts';
import { MetaRepository } from './repositories/meta.repository.ts';
import { SessionsRepository } from './repositories/sessions.repository.ts';
import { UsersRepository } from './repositories/users.repository.ts';

export interface DataModuleOptions {
  databaseRole: DatabaseRole;
}

const REPOSITORIES = [
  AccessLogsRepository,
  AnnouncementsRepository,
  ConsentsRepository,
  HealthRepository,
  ItemsRepository,
  MetaRepository,
  SessionsRepository,
  UsersRepository,
];

const ADAPTERS = [
  CloudflareAdapter,
  GoogleAuthAdapter,
  SearchAdapter,
  StorageAdapter,
  WebhookAlertAdapter,
];

@Module({})
export class DataModule {
  static forRoot(options: DataModuleOptions): DynamicModule {
    return {
      module: DataModule,
      providers: [
        {
          provide: DB,
          inject: [CONFIG],
          useFactory: (config: Config) => createDatabase(config, options.databaseRole),
        },
        DatabaseLifecycle,
        {
          provide: EMAIL_SENDER,
          inject: [CONFIG, PINO_LOGGER],
          useFactory: (config: Config, logger: Logger): EmailSender =>
            config.EMAIL_PROVIDER === 'noop' ? new NoopEmailSender() : new ConsoleEmailSender(logger),
        },
        ...REPOSITORIES,
        ...ADAPTERS,
      ],
      exports: [DB, EMAIL_SENDER, ...REPOSITORIES, ...ADAPTERS],
    };
  }
}
