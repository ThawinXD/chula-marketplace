import 'reflect-metadata';
import { GoogleAuthRequestSchema } from '@chula-marketplace/shared';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { configureApp, createFastifyAdapter } from '../app-factory.ts';
import { createPinoLogger, NestPinoLogger } from '../common/logger.ts';
import { AuthService } from '../services/auth.service.ts';
import { HealthService } from '../services/health.service.ts';
import { MetaService } from '../services/meta.service.ts';
import { AuthController } from './controllers/auth.controller.ts';
import { HealthController } from './controllers/health.controller.ts';
import { MetaController } from './controllers/meta.controller.ts';
import { zodOpenApi } from './swagger.ts';

async function createMinimalApp(enableSwagger: boolean): Promise<NestFastifyApplication> {
  const logger = createPinoLogger('silent');
  const moduleRef = await Test.createTestingModule({
    controllers: [HealthController, MetaController, AuthController],
    providers: [
      { provide: HealthService, useValue: {} },
      { provide: MetaService, useValue: {} },
      { provide: AuthService, useValue: {} },
    ],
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
  it('converts shared Zod 4 schemas into clean OpenAPI 3.0 schema objects', () => {
    const schema = zodOpenApi(GoogleAuthRequestSchema);
    expect('$schema' in schema).toBe(false);
    expect(schema.type).toBe('object');
    expect(Object.keys(schema.properties ?? {})).toEqual(['idToken', 'nonce', 'reauth']);
    expect(schema.required).toEqual(['idToken', 'nonce']);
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
      expect(spec.paths['/v1/auth/google']?.post?.requestBody?.content?.['application/json']?.schema?.required).toEqual([
        'idToken',
        'nonce',
      ]);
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
