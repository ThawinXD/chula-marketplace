import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import type { Config } from '../../common/config.ts';
import { CONFIG, PINO_LOGGER } from '../../common/tokens.ts';

@Injectable()
export class CloudflareAdapter {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(PINO_LOGGER) private readonly logger: Logger,
  ) {}

  /**
   * Purges deleted image URLs from Cloudflare's edge cache in batches.
   * No-ops cleanly when Cloudflare credentials are unset in local development or tests.
   */
  async purgeUrls(urls: readonly string[]): Promise<void> {
    if (urls.length === 0) return;
    const { CF_ZONE_ID, CF_API_TOKEN, CF_PURGE_BATCH } = this.config;
    if (!CF_ZONE_ID || !CF_API_TOKEN) {
      this.logger.debug({ count: urls.length }, 'Cloudflare purge skipped (credentials not configured)');
      return;
    }

    for (let i = 0; i < urls.length; i += CF_PURGE_BATCH) {
      const files = urls.slice(i, i + CF_PURGE_BATCH);
      const response = await fetch(
        `https://api.cloudflare.com/client/v4/zones/${CF_ZONE_ID}/purge_cache`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${CF_API_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ files }),
          signal: AbortSignal.timeout(10_000),
        },
      );
      const body = (await response.json().catch(() => null)) as { success?: boolean } | null;
      if (!response.ok || body?.success === false) {
        throw new Error(`Cloudflare cache purge failed with HTTP ${response.status}`);
      }
    }
  }
}
