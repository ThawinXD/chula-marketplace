import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ServicesModule } from '../services/services.module.ts';
import { AppErrorFilter } from './app-error.filter.ts';
import { AdminController } from './controllers/admin.controller.ts';
import { AnnouncementsController } from './controllers/announcements.controller.ts';
import { AuthController } from './controllers/auth.controller.ts';
import { ContactController } from './controllers/contact.controller.ts';
import { EmailController } from './controllers/email.controller.ts';
import { HealthController } from './controllers/health.controller.ts';
import { ItemsController } from './controllers/items.controller.ts';
import { MeController } from './controllers/me.controller.ts';
import { MetaController } from './controllers/meta.controller.ts';
import { ReportsController } from './controllers/reports.controller.ts';
import { UploadsController } from './controllers/uploads.controller.ts';
import { ClientContextGuard } from './guards/client-context.guard.ts';
import { InternalAuthGuard } from './guards/internal-auth.guard.ts';
import { IpRateLimitGuard } from './guards/ip-rate-limit.guard.ts';
import { PolicyGateGuard } from './guards/policy-gate.guard.ts';
import { SessionGuard } from './guards/session.guard.ts';
import { UserRateLimitGuard } from './guards/user-rate-limit.guard.ts';

export const HTTP_CONTROLLERS = [
  AdminController,
  AnnouncementsController,
  AuthController,
  ContactController,
  EmailController,
  HealthController,
  ItemsController,
  MeController,
  MetaController,
  ReportsController,
  UploadsController,
] as const;

/**
 * Presentation layer HTTP module. Imports only ServicesModule, never DataModule.
 * Registers the six global pipeline guards in strict execution order.
 */
@Module({
  imports: [ServicesModule.forRoot({ databaseRole: 'api' })],
  controllers: [...HTTP_CONTROLLERS],
  providers: [
    InternalAuthGuard,
    ClientContextGuard,
    IpRateLimitGuard,
    SessionGuard,
    UserRateLimitGuard,
    PolicyGateGuard,
    AppErrorFilter,
    { provide: APP_GUARD, useExisting: InternalAuthGuard },
    { provide: APP_GUARD, useExisting: ClientContextGuard },
    { provide: APP_GUARD, useExisting: IpRateLimitGuard },
    { provide: APP_GUARD, useExisting: SessionGuard },
    { provide: APP_GUARD, useExisting: PolicyGateGuard },
    { provide: APP_GUARD, useExisting: UserRateLimitGuard },
    { provide: APP_FILTER, useExisting: AppErrorFilter },
  ],
})
export class HttpModule {}
