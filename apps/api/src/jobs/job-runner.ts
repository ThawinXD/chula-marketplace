import 'reflect-metadata';
import { Module, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Logger } from 'pino';
import { CommonModule } from '../common/common.module.ts';
import { NestPinoLogger } from '../common/logger.ts';
import { PINO_LOGGER } from '../common/tokens.ts';
import { ServicesModule } from '../services/services.module.ts';

@Module({
  imports: [CommonModule, ServicesModule.forRoot({ databaseRole: 'api' })],
})
class ApiJobModule {}

@Module({
  imports: [CommonModule, ServicesModule.forRoot({ databaseRole: 'owner' })],
})
class OwnerJobModule {}

/**
 * Bootstraps a headless Nest application context (no HTTP server, no startup checks, no worker loops),
 * runs a standalone CLI job, logs structured status, and tears down all connections cleanly.
 */
export async function runStandaloneJob(
  role: 'api' | 'owner',
  jobName: string,
  fn: (ctx: INestApplicationContext) => Promise<{ ok: boolean; summary: Record<string, unknown> }>,
): Promise<void> {
  process.env['RUN_STARTUP_CHECKS'] = 'false';
  process.env['RUN_WORKERS'] = 'false';

  const moduleCls = role === 'owner' ? OwnerJobModule : ApiJobModule;
  const app = await NestFactory.createApplicationContext(moduleCls, { bufferLogs: true });
  const logger = app.get<Logger>(PINO_LOGGER);
  app.useLogger(new NestPinoLogger(logger));

  try {
    logger.info({ job: jobName, role }, 'Starting standalone job');
    const result = await fn(app);
    if (result.ok) {
      logger.info({ job: jobName, ...result.summary }, 'Standalone job finished');
    } else {
      logger.error({ job: jobName, ...result.summary }, 'Standalone job finished with errors');
      process.exitCode = 1;
    }
  } catch (error) {
    logger.error(
      { job: jobName, err: error instanceof Error ? error.message : String(error) },
      'Standalone job failed',
    );
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}
