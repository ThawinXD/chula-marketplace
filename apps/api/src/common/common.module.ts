import { Global, Module } from '@nestjs/common';
import { parseConfig, type Config } from './config.ts';
import { createLimiters, ViewDeduplicator } from './limiters.ts';
import { createPinoLogger } from './logger.ts';
import { CONFIG, LIMITERS, PINO_LOGGER, VIEW_DEDUP } from './tokens.ts';

@Global()
@Module({
  providers: [
    { provide: CONFIG, useFactory: () => parseConfig() },
    {
      provide: PINO_LOGGER,
      inject: [CONFIG],
      useFactory: (config: Config) => createPinoLogger(config.LOG_LEVEL, config.NODE_ENV),
    },
    { provide: LIMITERS, useFactory: createLimiters },
    { provide: VIEW_DEDUP, useFactory: () => new ViewDeduplicator() },
  ],
  exports: [CONFIG, PINO_LOGGER, LIMITERS, VIEW_DEDUP],
})
export class CommonModule {}
