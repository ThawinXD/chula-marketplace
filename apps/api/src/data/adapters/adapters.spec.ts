import { ListObjectsV2Command, PutBucketCorsCommand } from '@aws-sdk/client-s3';
import { MeilisearchRequestTimeOutError } from 'meilisearch';
import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../../common/config.ts';
import { createPinoLogger } from '../../common/logger.ts';
import { CloudflareAdapter } from './cloudflare.adapter.ts';
import { SearchAdapter, type SearchDocument } from './search.adapter.ts';
import { StorageAdapter } from './storage.adapter.ts';

function makeDoc(id: string): SearchDocument {
  return {
    id,
    title: `Listing ${id}`,
    description: 'desc',
    tags: [],
    priceThb: 100,
    categoryId: 1,
    dormBuildingId: 1,
    status: 'ACTIVE',
    expiresAtUnix: 2_000_000_000,
    publishedAtUnix: 1_900_000_000,
    sellerVerified: true,
    coverImageBaseUrl: `https://img.example.com/items/${id}/cover`,
  };
}

async function* asBatches(batches: SearchDocument[][]): AsyncGenerator<SearchDocument[]> {
  for (const batch of batches) yield batch;
}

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

  it.each([
    ['upsert', (a: SearchAdapter) => a.upsert([makeDoc('a')])],
    ['deleteDocument', (a: SearchAdapter) => a.deleteDocument('a')],
    ['deleteDocuments', (a: SearchAdapter) => a.deleteDocuments(['a'])],
    ['listAllDocumentIds', (a: SearchAdapter) => a.listAllDocumentIds()],
  ])('SearchAdapter.%s gives up after 10s when Meilisearch stops answering', async (_name, call) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const originalFetch = globalThis.fetch;
    try {
      // A server that accepts the request and never answers: only the request's own signal ends it.
      globalThis.fetch = vi.fn((_input, init) => {
        const signal = init?.signal;
        if (!signal) return Promise.reject(new Error('request was sent without a timeout'));
        return new Promise<Response>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        });
      }) as typeof fetch;

      const adapter = new SearchAdapter({
        MEILI_URL: 'http://127.0.0.1:7700',
        MEILI_SEARCH_KEY: 'search-key',
        MEILI_WRITE_KEY: 'write-key',
      } as Config);

      const outcome = call(adapter).then(
        () => 'resolved',
        (error: unknown) => error,
      );
      await vi.advanceTimersByTimeAsync(10_000);
      const error = await outcome;
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).cause).toBeInstanceOf(MeilisearchRequestTimeOutError);
    } finally {
      globalThis.fetch = originalFetch;
      vi.useRealTimers();
    }
  });

  it('SearchAdapter.rebuildIndex (write key) upserts before deleting only stale IDs and uses a 120s waitTask timeout', async () => {
    const adapter = new SearchAdapter({
      MEILI_URL: 'http://127.0.0.1:7700',
      MEILI_SEARCH_KEY: 'search-key',
      MEILI_WRITE_KEY: 'write-key',
    } as Config);

    const calls: string[] = [];
    const waitOptionsSeen: Array<{ timeout?: number; interval?: number } | undefined> = [];
    const deletedBatches: string[][] = [];
    let deleteAllCalled = false;

    const fakeTask = (uid: number, status: 'succeeded' | 'failed' = 'succeeded', error: unknown = null) => ({
      waitTask: vi.fn(async (opts?: { timeout?: number; interval?: number }) => {
        waitOptionsSeen.push(opts);
        return { uid, status, error };
      }),
    });

    const fakeIndex = {
      updateSettings: vi.fn(() => {
        calls.push('updateSettings');
        return fakeTask(1);
      }),
      getDocuments: vi.fn(async () => {
        calls.push('getDocuments');
        return { results: [{ id: 'live-1' }, { id: 'stale-1' }, { id: 'stale-2' }] };
      }),
      addDocuments: vi.fn((docs: SearchDocument[]) => {
        calls.push(`addDocuments:${docs.map((d) => d.id).join(',')}`);
        return fakeTask(2);
      }),
      deleteDocuments: vi.fn((ids: string[]) => {
        calls.push(`deleteDocuments:${ids.join(',')}`);
        deletedBatches.push(ids);
        return fakeTask(3);
      }),
      deleteAllDocuments: vi.fn(() => {
        deleteAllCalled = true;
        return fakeTask(99);
      }),
    };

    (adapter as unknown as { writeClient: { index: () => typeof fakeIndex } }).writeClient = {
      index: () => fakeIndex,
    };

    const indexed = await adapter.rebuildIndex(
      asBatches([[makeDoc('live-1')], [makeDoc('live-2')]]),
    );

    expect(indexed).toBe(2);
    expect(deleteAllCalled).toBe(false);
    expect(deletedBatches).toEqual([['stale-1', 'stale-2']]);
    expect(calls).toEqual([
      'updateSettings',
      'getDocuments',
      'addDocuments:live-1',
      'addDocuments:live-2',
      'deleteDocuments:stale-1,stale-2',
    ]);
    expect(waitOptionsSeen.length).toBe(4);
    for (const opts of waitOptionsSeen) {
      expect(opts?.timeout).toBe(120_000);
    }
  });

  it('SearchAdapter.rebuildIndex (write key) throws on failed Meilisearch task without deleting existing docs', async () => {
    const adapter = new SearchAdapter({
      MEILI_URL: 'http://127.0.0.1:7700',
      MEILI_SEARCH_KEY: 'search-key',
      MEILI_WRITE_KEY: 'write-key',
    } as Config);

    const deleteDocuments = vi.fn();
    let addCalls = 0;
    const fakeIndex = {
      updateSettings: () => ({
        waitTask: async () => ({ uid: 1, status: 'succeeded', error: null }),
      }),
      getDocuments: async () => ({ results: [{ id: 'existing-1' }] }),
      addDocuments: () => {
        addCalls += 1;
        return {
          waitTask: async () =>
            addCalls === 1
              ? { uid: 2, status: 'succeeded', error: null }
              : {
                  uid: 3,
                  status: 'failed',
                  error: { code: 'invalid_document_id', message: 'bad doc' },
                },
        };
      },
      deleteDocuments,
    };

    (adapter as unknown as { writeClient: { index: () => typeof fakeIndex } }).writeClient = {
      index: () => fakeIndex,
    };

    await expect(
      adapter.rebuildIndex(asBatches([[makeDoc('live-1')], [makeDoc('live-2')]])),
    ).rejects.toThrow(/finished with status "failed".*invalid_document_id/);
    expect(deleteDocuments).not.toHaveBeenCalled();
  });

  it('SearchAdapter.rebuildIndex (master key) throws on failed addDocuments task and cleans up items_new', async () => {
    const adapter = new SearchAdapter({
      MEILI_URL: 'http://127.0.0.1:7700',
      MEILI_SEARCH_KEY: 'search-key',
      MEILI_WRITE_KEY: 'write-key',
      MEILI_MASTER_KEY: 'master-key',
    } as Config);

    const originalFetch = globalThis.fetch;
    const requests: Array<{ method: string; path: string }> = [];
    const taskResults = new Map<number, { status: string; error: unknown }>();
    let nextUid = 1;

    const enqueue = (status: string, error: unknown = null) => {
      const uid = nextUid++;
      taskResults.set(uid, { status, error });
      return new Response(JSON.stringify({ taskUid: uid, status: 'enqueued' }), {
        status: 202,
        headers: { 'content-type': 'application/json' },
      });
    };

    try {
      globalThis.fetch = vi.fn(async (input, init) => {
        const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
        const method = (init?.method ?? 'GET').toUpperCase();
        requests.push({ method, path: url.pathname });

        if (method === 'GET' && url.pathname.startsWith('/tasks/')) {
          const uid = Number(url.pathname.slice('/tasks/'.length));
          const result = taskResults.get(uid) ?? { status: 'succeeded', error: null };
          return new Response(JSON.stringify({ uid, ...result }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (method === 'POST' && url.pathname === '/indexes') {
          const body = JSON.parse(String(init?.body ?? '{}')) as { uid?: string };
          if (body.uid === 'items') {
            return enqueue('failed', { code: 'index_already_exists', message: 'exists' });
          }
          return enqueue('succeeded');
        }
        if (method === 'DELETE' && url.pathname === '/indexes/items_new') {
          return enqueue('failed', { code: 'index_not_found', message: 'missing' });
        }
        if (method === 'PATCH' && url.pathname === '/indexes/items_new/settings') {
          return enqueue('succeeded');
        }
        if (method === 'POST' && url.pathname === '/indexes/items_new/documents') {
          return enqueue('failed', { code: 'internal', message: 'disk full' });
        }
        throw new Error(`Unexpected Meilisearch request: ${method} ${url.pathname}`);
      }) as typeof fetch;

      await expect(adapter.rebuildIndex(asBatches([[makeDoc('live-1')]]))).rejects.toThrow(
        /addDocuments\(items_new\).*disk full/,
      );

      // Should never call swapIndexes, and should attempt cleanup of items_new on failure.
      expect(requests.some((r) => r.path === '/swap-indexes')).toBe(false);
      expect(requests.filter((r) => r.method === 'DELETE' && r.path === '/indexes/items_new')).toHaveLength(2);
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

  it('StorageAdapter passes AbortSignal timeouts on S3 requests and defaults missing LastModified to now', async () => {
    const adapter = new StorageAdapter({
      S3_REGION: 'garage',
      S3_ACCESS_KEY_ID: 'key',
      S3_SECRET_ACCESS_KEY: 'secret',
      S3_INTERNAL_ENDPOINT: 'http://127.0.0.1:3900',
      S3_PUBLIC_UPLOAD_ENDPOINT: 'http://127.0.0.1:3900',
      WEB_BASE_URL: 'https://marketplace.example.com',
    } as Config);

    const seenSignals: unknown[] = [];
    const internalS3 = (
      adapter as unknown as {
        s3: { send: (cmd: unknown, opts?: { abortSignal?: AbortSignal }) => Promise<unknown> };
      }
    ).s3;
    internalS3.send = async (cmd: unknown, opts?: { abortSignal?: AbortSignal }) => {
      seenSignals.push(opts?.abortSignal);
      if (cmd instanceof ListObjectsV2Command) {
        return { Contents: [{ Key: 'items/a/1-full.webp' }], IsTruncated: false };
      }
      return { Errors: [] };
    };

    try {
      const before = Date.now();
      const listed = await adapter.list('images', 'items/');
      const after = Date.now();
      expect(listed).toHaveLength(1);
      expect(listed[0]!.lastModified.getTime()).toBeGreaterThanOrEqual(before);
      expect(listed[0]!.lastModified.getTime()).toBeLessThanOrEqual(after);

      await adapter.put('images', 'items/a/1-full.webp', Buffer.from('x'), 'image/webp');
      await adapter.deleteMany('images', ['items/a/1-full.webp']);
      await adapter.getBuffer('images', 'items/a/1-full.webp');

      expect(seenSignals).toHaveLength(4);
      for (const sig of seenSignals) {
        expect(sig).toBeInstanceOf(AbortSignal);
      }
    } finally {
      adapter.onModuleDestroy();
    }
  });

  it('StorageAdapter.getBuffer rejects objects exceeding maxBytes via ContentLength without reading body', async () => {
    const adapter = new StorageAdapter({
      S3_ENDPOINT: 'http://127.0.0.1:3900',
      S3_PUBLIC_ENDPOINT: 'http://127.0.0.1:3900',
      S3_REGION: 'garage',
      S3_ACCESS_KEY: 'test',
      S3_SECRET_KEY: 'test',
      S3_FORCE_PATH_STYLE: true,
    } as unknown as Config);

    const destroy = vi.fn();
    const transformToByteArray = vi.fn(async () => new Uint8Array(100));
    const fakeClient = {
      send: vi.fn(async () => ({
        ContentLength: 100,
        Body: { destroy, transformToByteArray },
      })),
      destroy: vi.fn(),
    };
    (adapter as unknown as { s3: typeof fakeClient }).s3 = fakeClient;

    try {
      const result = await adapter.getBuffer('uploads', 'u/large', 50);
      expect(result).toBeNull();
      expect(destroy).toHaveBeenCalledTimes(1);
      expect(transformToByteArray).not.toHaveBeenCalled();
    } finally {
      adapter.onModuleDestroy();
    }
  });

  it('StorageAdapter.getBuffer aborts chunked streams once received bytes exceed maxBytes', async () => {
    const adapter = new StorageAdapter({
      S3_ENDPOINT: 'http://127.0.0.1:3900',
      S3_PUBLIC_ENDPOINT: 'http://127.0.0.1:3900',
      S3_REGION: 'garage',
      S3_ACCESS_KEY: 'test',
      S3_SECRET_KEY: 'test',
      S3_FORCE_PATH_STYLE: true,
    } as unknown as Config);

    let yielded = 0;
    const destroy = vi.fn();
    const body = {
      destroy,
      transformToByteArray: vi.fn(),
      async *[Symbol.asyncIterator]() {
        yielded++;
        yield Buffer.alloc(30, 1);
        yielded++;
        yield Buffer.alloc(30, 2);
        yielded++;
        yield Buffer.alloc(30, 3);
      },
    };
    const fakeClient = {
      send: vi.fn(async () => ({ Body: body })),
      destroy: vi.fn(),
    };
    (adapter as unknown as { s3: typeof fakeClient }).s3 = fakeClient;

    try {
      const result = await adapter.getBuffer('uploads', 'u/chunked', 50);
      expect(result).toBeNull();
      expect(yielded).toBe(2);
      expect(destroy).toHaveBeenCalledTimes(1);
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
