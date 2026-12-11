import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { configureApp, createFastifyAdapter } from './app-factory.ts';
import { AppModule } from './app.module.ts';
import { parseConfig } from './common/config.ts';
import { createPinoLogger, NestPinoLogger } from './common/logger.ts';

async function bootstrap(): Promise<void> {
  const config = parseConfig();
  const pinoLogger = createPinoLogger(config.LOG_LEVEL, config.NODE_ENV);
  const adapter = createFastifyAdapter(pinoLogger);

  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter, {
    logger: new NestPinoLogger(pinoLogger),
  });

  const enableSwagger = config.NODE_ENV !== 'production';
  configureApp(app, { enableSwagger });

  await app.listen(config.PORT, config.HOST);
  pinoLogger.info(
    {
      host: config.HOST,
      port: config.PORT,
      ...(enableSwagger ? { docs: `http://127.0.0.1:${config.PORT}/docs` } : {}),
    },
    'API listening',
  );
}

await bootstrap();
