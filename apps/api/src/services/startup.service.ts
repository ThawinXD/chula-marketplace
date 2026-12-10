import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import type { Logger } from 'pino';
import type { Config } from '../common/config.ts';
import { CONFIG, PINO_LOGGER } from '../common/tokens.ts';
import { SearchAdapter } from '../data/adapters/search.adapter.ts';
import { StorageAdapter } from '../data/adapters/storage.adapter.ts';

@Injectable()
export class StartupChecksService implements OnApplicationBootstrap {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(PINO_LOGGER) private readonly logger: Logger,
    private readonly storage: StorageAdapter,
    private readonly search: SearchAdapter,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.RUN_STARTUP_CHECKS) return;

    // Missing Garage buckets are fatal: uploads and images cannot operate without them.
    await this.storage.ensureStorage();

    // Meilisearch can be down at boot while browsing falls back to PostgreSQL.
    try {
      await this.search.ensureSettings();
    } catch (error) {
      this.logger.warn(
        { err: error instanceof Error ? error.message : String(error) },
        'Meilisearch settings sync skipped at startup; running in degraded mode until available',
      );
    }
  }
}
