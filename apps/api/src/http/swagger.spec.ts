import 'reflect-metadata';
import {
  EditRequestSchema,
  GoogleAuthRequestSchema,
  PublishRequestSchema,
} from '@chula-marketplace/shared';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { configureApp, createFastifyAdapter } from '../app-factory.ts';
import { createPinoLogger, NestPinoLogger } from '../common/logger.ts';
import { AnnouncementsService } from '../services/announcements.service.ts';
import { AuthService } from '../services/auth.service.ts';
import { ContactService } from '../services/contact.service.ts';
import { EmailPreferencesService } from '../services/email-preferences.service.ts';
import { ErasureService } from '../services/erasure.service.ts';
import { ExportService } from '../services/export.service.ts';
import { HealthService } from '../services/health.service.ts';
import { ItemsService } from '../services/items.service.ts';
import { MetaService } from '../services/meta.service.ts';
import { ModerationService } from '../services/moderation.service.ts';
import { NotificationEmailService } from '../services/notification-email.service.ts';
import { NotificationsService } from '../services/notifications.service.ts';
import { ProfileService } from '../services/profile.service.ts';
import { ReportsService } from '../services/reports.service.ts';
import { SearchService } from '../services/search.service.ts';
import { TakedownsService } from '../services/takedowns.service.ts';
import { UploadsService } from '../services/uploads.service.ts';
import { HTTP_CONTROLLERS } from './http.module.ts';
import { zodOpenApi } from './swagger.ts';

async function createMinimalApp(enableSwagger: boolean): Promise<NestFastifyApplication> {
  const logger = createPinoLogger('silent');
  const moduleRef = await Test.createTestingModule({
    controllers: [...HTTP_CONTROLLERS],
    providers: [
      HealthService,
      MetaService,
      ModerationService,
      NotificationEmailService,
      NotificationsService,
      AnnouncementsService,
      AuthService,
      ContactService,
      EmailPreferencesService,
      ErasureService,
      ExportService,
      ProfileService,
      ReportsService,
      TakedownsService,
      UploadsService,
      ItemsService,
      SearchService,
    ].map((provide) => ({ provide, useValue: {} })),
  }).compile();

  const app = moduleRef.createNestApplication<NestFastifyApplication>(
    createFastifyAdapter(logger),
    { logger: new NestPinoLogger(logger) },
  );
  configureApp(app, { enableSwagger });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

describe('Swagger / OpenAPI', () => {
  it('converts shared Zod 4 schemas (including transforms) into clean OpenAPI 3.0 schema objects', () => {
    const schema = zodOpenApi(GoogleAuthRequestSchema);
    expect('$schema' in schema).toBe(false);
    expect(schema.type).toBe('object');
    expect(Object.keys(schema.properties ?? {})).toEqual(['idToken', 'nonce', 'reauth']);
    expect(schema.required).toEqual(['idToken', 'nonce']);

    const publishSchema = zodOpenApi(PublishRequestSchema);
    expect(publishSchema.type).toBe('object');
    expect(publishSchema.properties?.['title']).toBeDefined();
    expect(publishSchema.properties?.['uploadIds']).toBeDefined();

    const editSchema = zodOpenApi(EditRequestSchema);
    expect(editSchema.type).toBe('object');
    expect(editSchema.properties?.['images']).toBeDefined();
  });

  it('serves Swagger UI at /docs and OpenAPI JSON at /docs-json when enabled', async () => {
    const app = await createMinimalApp(true);
    try {
      const ui = await app.inject({ method: 'GET', url: '/docs' });
      expect([200, 302]).toContain(ui.statusCode);

      const json = await app.inject({ method: 'GET', url: '/docs-json' });
      expect(json.statusCode).toBe(200);
      const spec = json.json();
      expect(spec.openapi).toMatch(/^3\./);
      expect(spec.paths['/v1/health']).toBeDefined();
      expect(spec.paths['/v1/meta']).toBeDefined();
      expect(spec.paths['/v1/meta/search-suggestions']).toBeDefined();
      expect(spec.paths['/v1/auth/google']?.post?.requestBody?.content?.['application/json']?.schema?.required).toEqual([
        'idToken',
        'nonce',
      ]);

      // Query parameters derived from shared Zod schemas
      const browseParams: Array<{ name: string; in: string; required?: boolean }> =
        spec.paths['/v1/items']?.get?.parameters ?? [];
      expect(browseParams.every((p) => p.in === 'query')).toBe(true);
      expect(browseParams.map((p) => p.name)).toEqual([
        'q',
        'category',
        'dorm',
        'tags',
        'minPrice',
        'maxPrice',
        'sort',
        'page',
        'limit',
        'purpose',
      ]);

      const myItemsParams: Array<{ name: string; in: string; schema?: { enum?: string[] } }> =
        spec.paths['/v1/me/items']?.get?.parameters ?? [];
      expect(myItemsParams).toHaveLength(1);
      expect(myItemsParams[0]).toMatchObject({
        name: 'tab',
        in: 'query',
        schema: { type: 'string', enum: ['live', 'expired', 'ended'], default: 'live' },
      });

      // Phase 5 request bodies & paths
      expect(spec.paths['/v1/me/profile']?.patch?.requestBody?.content?.['application/json']?.schema).toBeDefined();
      expect(spec.paths['/v1/me/avatar']?.put?.requestBody?.content?.['application/json']?.schema).toBeDefined();
      expect(spec.paths['/v1/me']?.delete?.requestBody?.content?.['application/json']?.schema).toBeDefined();
      expect(spec.paths['/v1/items/{id}/reports']?.post?.requestBody?.content?.['application/json']?.schema).toBeDefined();
      expect(spec.paths['/v1/items/{id}/contact-state']?.get).toBeDefined();
      expect(spec.paths['/v1/items/{id}/contact']?.get).toBeDefined();
      expect(spec.paths['/v1/me/export']?.get).toBeDefined();
      expect(
        spec.paths['/v1/me/email-preferences']?.patch?.requestBody?.content?.['application/json']?.schema,
      ).toBeDefined();
      expect(
        spec.paths['/v1/me/notification-email']?.post?.requestBody?.content?.['application/json']?.schema,
      ).toBeDefined();
      expect(spec.paths['/v1/me/notification-email']?.delete).toBeDefined();
      expect(
        spec.paths['/v1/me/notification-email/verify']?.post?.requestBody?.content?.['application/json']?.schema,
      ).toBeDefined();
      expect(spec.paths['/v1/me/notifications']?.get).toBeDefined();
      expect(
        spec.paths['/v1/me/notifications/read']?.post?.requestBody?.content?.['application/json']?.schema,
      ).toBeDefined();
      expect(
        spec.paths['/v1/email/unsubscribe']?.post?.requestBody?.content?.['application/json']?.schema,
      ).toBeDefined();

      // Phase 6 admin query params and request bodies
      const accessLogParams: Array<{ name: string; in: string; required?: boolean }> =
        spec.paths['/v1/admin/access-logs']?.get?.parameters ?? [];
      expect(accessLogParams.map((p) => p.name)).toEqual([
        'actorId',
        'targetId',
        'eventType',
        'from',
        'to',
        'purpose',
        'limit',
      ]);
      expect(spec.paths['/v1/admin/takedowns']?.post?.requestBody?.content?.['application/json']?.schema).toBeDefined();
      expect(spec.paths['/v1/admin/announcements']?.post?.requestBody?.content?.['application/json']?.schema).toBeDefined();
      expect(spec.paths['/v1/admin/items/{id}/legal-hold']?.post?.requestBody?.content?.['application/json']?.schema).toBeDefined();

      // Every path placeholder across all routes has a matching OpenAPI path parameter
      for (const [routePath, methods] of Object.entries<Record<string, { parameters?: Array<{ name: string; in: string }> }>>(spec.paths)) {
        const placeholders = [...routePath.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]!);
        for (const [method, op] of Object.entries(methods)) {
          const pathParams = (op.parameters ?? []).filter((p) => p.in === 'path').map((p) => p.name);
          for (const placeholder of placeholders) {
            expect(pathParams, `${method.toUpperCase()} ${routePath} missing path param ${placeholder}`).toContain(
              placeholder,
            );
          }
        }
      }
      expect(spec.components.securitySchemes['internal-token']).toMatchObject({
        type: 'apiKey',
        in: 'header',
        name: 'X-Internal-Token',
      });
      expect(spec.components.securitySchemes['session']).toMatchObject({
        type: 'apiKey',
        in: 'header',
        name: 'Authorization',
      });
    } finally {
      await app.close();
    }
  });

  it('does not expose /docs or /docs-json when disabled (production)', async () => {
    const app = await createMinimalApp(false);
    try {
      const ui = await app.inject({ method: 'GET', url: '/docs' });
      expect(ui.statusCode).toBe(404);
      const json = await app.inject({ method: 'GET', url: '/docs-json' });
      expect(json.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});
