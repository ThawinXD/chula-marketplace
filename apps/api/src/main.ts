import 'reflect-metadata';
import { Module, type DynamicModule } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Logger } from 'pino';
import { configureApp, createFastifyAdapter } from './app-factory.ts';
import { CommonModule } from './common/common.module.ts';
import { parseConfig, type Config } from './common/config.ts';
import { createPinoLogger, NestPinoLogger } from './common/logger.ts';
import { HttpModule } from './http/http.module.ts';
import { WorkerModule } from './worker/worker.module.ts';

@Module({})
class RuntimeAppModule {
  static register(config: Config, logger: Logger): DynamicModule {
    return {
      module: RuntimeAppModule,
      imports: [CommonModule.forRuntime(config, logger), HttpModule, WorkerModule],
    };
  }
}

async function bootstrap(): Promise<void> {
  const config = parseConfig();
  const pinoLogger = createPinoLogger(config.LOG_LEVEL, config.NODE_ENV);
  const adapter = createFastifyAdapter(pinoLogger);

  const app = await NestFactory.create<NestFastifyApplication>(
    RuntimeAppModule.register(config, pinoLogger),
    adapter,
    { logger: new NestPinoLogger(pinoLogger) },
  );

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
