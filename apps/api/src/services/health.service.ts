import { statfs } from 'node:fs/promises';
import type { Db } from '@chula-marketplace/db';
import type { HealthResponse, HealthStatus } from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DB } from '../common/tokens.ts';
import { SearchAdapter } from '../data/adapters/search.adapter.ts';
import { StorageAdapter } from '../data/adapters/storage.adapter.ts';
import { HealthRepository } from '../data/repositories/health.repository.ts';

@Injectable()
export class HealthService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly healthRepo: HealthRepository,
    private readonly storage: StorageAdapter,
    private readonly search: SearchAdapter,
  ) {}

  async getHealth(): Promise<HealthResponse> {
    const [dbOk, storageOk, searchOk, diskUsedPercent] = await Promise.all([
      this.healthRepo.ping(this.db),
      this.storage.isHealthy(),
      this.search.isHealthy(),
      readDiskUsedPercent(),
    ]);

    let outboxBacklog = 0;
    let oldestOutboxAgeSeconds = 0;
    let pendingPurges = 0;
    let stuckPurges = 0;

    if (dbOk) {
      try {
        const [outbox, purges] = await Promise.all([
          this.healthRepo.getOutboxStats(this.db),
          this.healthRepo.getPurgeStats(this.db),
        ]);
        outboxBacklog = outbox.backlog;
        oldestOutboxAgeSeconds = outbox.oldestAgeSeconds;
        pendingPurges = purges.pending;
        stuckPurges = purges.stuck;
      } catch {
        // Keep zeros if stats query fails momentarily
      }
    }

    const status: HealthStatus = !dbOk || !storageOk ? 'down' : !searchOk ? 'degraded' : 'ok';

    return {
      status,
      db: dbOk ? 'ok' : 'down',
      storage: storageOk ? 'ok' : 'down',
      search: searchOk ? 'ok' : 'down',
      outboxBacklog,
      oldestOutboxAgeSeconds,
      pendingPurges,
      stuckPurges,
      diskUsedPercent,
    };
  }
}

async function readDiskUsedPercent(): Promise<number> {
  try {
    const stats = await statfs(process.cwd());
    if (stats.blocks === 0) return 0;
    const used = stats.blocks - stats.bfree;
    return Math.min(100, Math.max(0, Math.round((used / stats.blocks) * 100)));
  } catch {
    return 0;
  }
}
