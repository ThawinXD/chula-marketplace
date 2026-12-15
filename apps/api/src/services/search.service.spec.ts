import type { Db } from '@chula-marketplace/db';
import { BrowseQuerySchema } from '@chula-marketplace/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../common/config.ts';
import { createPinoLogger } from '../common/logger.ts';
import type { SearchAdapter } from '../data/adapters/search.adapter.ts';
import type { AnalyticsRepository } from '../data/repositories/analytics.repository.ts';
import type { ItemsRepository } from '../data/repositories/items.repository.ts';
import type { MetaRepository } from '../data/repositories/meta.repository.ts';
import { SearchService } from './search.service.ts';

describe('SearchService.browse', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('never matches a listing after it expires, though the filter time is a whole minute', async () => {
    const now = new Date('2026-12-14T10:15:50.000Z');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);

    const search = vi.fn(async (_q: string, _params: { filter?: string | string[] }) => ({
      hits: [],
      estimatedTotalHits: 0,
    }));
    const service = new SearchService(
      {} as Db,
      { IMG_PUBLIC_BASE: 'https://img.example.com' } as Config,
      createPinoLogger('silent'),
      { search } as unknown as SearchAdapter,
      {} as ItemsRepository,
      {} as MetaRepository,
      { insertSearchPerformed: vi.fn(async () => undefined) } as unknown as AnalyticsRepository,
    );

    await service.browse(BrowseQuerySchema.parse({}));

    const filter = String(search.mock.calls[0]![1].filter);
    const bound = Number(/expiresAtUnix > (\d+)/.exec(filter)?.[1]);
    // The filter is `expiresAtUnix > bound`: a listing that expired at 10:15:20 must not match.
    expect(bound).toBeGreaterThanOrEqual(Math.floor(now.getTime() / 1000));
    expect(bound % 60).toBe(0);
  });

  it('falls back to newest when sort=relevance is requested without a query', async () => {
    const search = vi.fn(
      async (_q: string, _params: { filter?: string | string[]; sort?: string[] }) => ({
        hits: [],
        estimatedTotalHits: 0,
      }),
    );
    const service = new SearchService(
      {} as Db,
      { IMG_PUBLIC_BASE: 'https://img.example.com' } as Config,
      createPinoLogger('silent'),
      { search } as unknown as SearchAdapter,
      {} as ItemsRepository,
      {} as MetaRepository,
      { insertSearchPerformed: vi.fn(async () => undefined) } as unknown as AnalyticsRepository,
    );

    await service.browse(BrowseQuerySchema.parse({ sort: 'relevance' }));
    expect(search.mock.calls[0]![1].sort).toEqual(['publishedAtUnix:desc']);

    await service.browse(BrowseQuerySchema.parse({ q: 'พัดลม', sort: 'relevance' }));
    expect(search.mock.calls[1]![1].sort).toBeUndefined();
  });

  it('breaks price sort ties by newest publishedAtUnix', async () => {
    const search = vi.fn(
      async (_q: string, _params: { filter?: string | string[]; sort?: string[] }) => ({
        hits: [],
        estimatedTotalHits: 0,
      }),
    );
    const service = new SearchService(
      {} as Db,
      { IMG_PUBLIC_BASE: 'https://img.example.com' } as Config,
      createPinoLogger('silent'),
      { search } as unknown as SearchAdapter,
      {} as ItemsRepository,
      {} as MetaRepository,
      { insertSearchPerformed: vi.fn(async () => undefined) } as unknown as AnalyticsRepository,
    );

    await service.browse(BrowseQuerySchema.parse({ sort: 'price_asc' }));
    expect(search.mock.calls[0]![1].sort).toEqual(['priceThb:asc', 'publishedAtUnix:desc']);

    await service.browse(BrowseQuerySchema.parse({ sort: 'price_desc' }));
    expect(search.mock.calls[1]![1].sort).toEqual(['priceThb:desc', 'publishedAtUnix:desc']);
  });
});
