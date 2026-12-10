import { randomUUID } from 'node:crypto';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Logger } from 'pino';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createFastifyAdapter(logger: Logger): FastifyAdapter {
  return new FastifyAdapter({
    trustProxy: true,
    loggerInstance: logger,
    genReqId(req: { headers: Record<string, string | string[] | undefined> }) {
      const header = req.headers['x-request-id'];
      const candidate = typeof header === 'string' ? header.trim() : '';
      return UUID_RE.test(candidate) ? candidate : randomUUID();
    },
  });
}

/**
 * Applies HTTP configuration shared by main.ts and integration tests:
 * X-Request-Id response echo hook, /v1 global prefix, and clean shutdown hooks.
 */
export function configureApp(app: NestFastifyApplication): void {
  const fastify = app.getHttpAdapter().getInstance();
  fastify.addHook('onRequest', async (request, reply) => {
    reply.header('X-Request-Id', request.id);
  });

  app.setGlobalPrefix('v1');
  app.enableShutdownHooks();
}
