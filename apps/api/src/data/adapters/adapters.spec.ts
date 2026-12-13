import { PutBucketCorsCommand } from '@aws-sdk/client-s3';
import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../../common/config.ts';
import { createPinoLogger } from '../../common/logger.ts';
import { CloudflareAdapter } from './cloudflare.adapter.ts';
import { SearchAdapter } from './search.adapter.ts';
import { StorageAdapter } from './storage.adapter.ts';

describe('Adapters', () => {
  it('SearchAdapter.isHealthy passes an AbortSignal timeout and validates status=available', async () => {
    const adapter = new SearchAdapter({
      MEILI_URL: 'http://127.0.0.1:7700/',
      MEILI_SEARCH_KEY: 'search-key',
      MEILI_WRITE_KEY: 'write-key',
    } as Config);

    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = vi.fn(async (_input, init) => {
        expect(init?.signal).toBeInstanceOf(AbortSignal);
        return new Response(JSON.stringify({ status: 'available' }), { status: 200 });
      }) as typeof fetch;
      expect(await adapter.isHealthy()).toBe(true);

      globalThis.fetch = vi.fn(async () => {
        throw new DOMException('Aborted', 'AbortError');
      }) as typeof fetch;
      expect(await adapter.isHealthy()).toBe(false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('StorageAdapter.ensureStorage strips trailing slashes from WEB_BASE_URL for CORS origins', async () => {
    const adapter = new StorageAdapter({
      S3_REGION: 'garage',
      S3_ACCESS_KEY_ID: 'key',
      S3_SECRET_ACCESS_KEY: 'secret',
      S3_INTERNAL_ENDPOINT: 'http://127.0.0.1:3900',
      S3_PUBLIC_UPLOAD_ENDPOINT: 'http://127.0.0.1:3900',
      WEB_BASE_URL: 'https://marketplace.example.com/',
    } as Config);

    const sentCommands: unknown[] = [];
    const internalS3 = (adapter as unknown as { s3: { send: (cmd: unknown) => Promise<void> } }).s3;
    internalS3.send = async (cmd: unknown) => {
      sentCommands.push(cmd);
    };

    try {
      await adapter.ensureStorage();
      const corsCmd = sentCommands.find(
        (cmd): cmd is PutBucketCorsCommand => cmd instanceof PutBucketCorsCommand,
      );
      expect(corsCmd?.input.CORSConfiguration?.CORSRules?.[0]?.AllowedOrigins).toEqual([
        'https://marketplace.example.com',
      ]);
    } finally {
      adapter.onModuleDestroy();
    }
  });

  it('CloudflareAdapter throws when response JSON reports success=false even on HTTP 200', async () => {
    const adapter = new CloudflareAdapter(
      {
        CF_ZONE_ID: 'zone-1',
        CF_API_TOKEN: 'token-1',
        CF_PURGE_BATCH: 30,
      } as Config,
      createPinoLogger('silent', 'test'),
    );

    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = vi.fn(
        async () => new Response(JSON.stringify({ success: false }), { status: 200 }),
      ) as typeof fetch;
      await expect(adapter.purgeUrls(['https://img.example.com/a.webp'])).rejects.toThrow(
        /Cloudflare cache purge failed/,
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
