import { randomUUID } from 'node:crypto';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { LogController } from 'fastify';
import type { Logger } from 'pino';
import { setupSwagger } from './http/swagger.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ConfigureAppOptions {
  enableSwagger?: boolean;
}

export function createFastifyAdapter(logger: Logger): FastifyAdapter {
  return new FastifyAdapter({
    trustProxy: true,
    loggerInstance: logger,
    logController: new LogController({ disableRequestLogging: true }),
    genReqId(req: { headers: Record<string, string | string[] | undefined> }) {
      const header = req.headers['x-request-id'];
      const candidate = typeof header === 'string' ? header.trim() : '';
      return UUID_RE.test(candidate) ? candidate : randomUUID();
    },
  });
}

/**
 * Applies HTTP configuration shared by main.ts and integration tests:
 * X-Request-Id response echo hook, single-line request completion logs,
 * /v1 global prefix, optional non-production Swagger docs, and clean shutdown hooks.
 */
export function configureApp(
  app: NestFastifyApplication,
  options: ConfigureAppOptions = {},
): void {
  const fastify = app.getHttpAdapter().getInstance();
  fastify.addHook('onRequest', async (request, reply) => {
    reply.header('X-Request-Id', request.id);
  });
  fastify.addHook('onResponse', async (request, reply) => {
    request.log.info(
      {
        method: request.method,
        url: request.url,
        statusCode: reply.statusCode,
        responseTimeMs: Math.round(reply.elapsedTime * 100) / 100,
      },
      `${request.method} ${request.url} ${reply.statusCode}`,
    );
  });

  app.setGlobalPrefix('v1');
  if (options.enableSwagger) {
    setupSwagger(app);
  }
  app.enableShutdownHooks();
}
