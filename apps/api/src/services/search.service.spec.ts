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

  it('computes categoryCounts filtered by active non-category filters (dorm/price/q) and skips facets for SUGGESTION', async () => {
    const search = vi.fn(
      async (_q: string, _params: { filter?: string | string[]; facets?: string[]; limit?: number }) => ({
        hits: [],
        estimatedTotalHits: 0,
        facetDistribution: {
          categoryId: { '1': 2, '3': 1 },
        },
      }),
    );
    const metaRepo = {
      findCategoryIdBySlug: vi.fn(async () => 1),
      findDormIdBySlug: vi.fn(async () => 7),
    } as unknown as MetaRepository;

    const service = new SearchService(
      {} as Db,
      { IMG_PUBLIC_BASE: 'https://img.example.com' } as Config,
      createPinoLogger('silent'),
      { search } as unknown as SearchAdapter,
      {} as ItemsRepository,
      metaRepo,
      { insertSearchPerformed: vi.fn(async () => undefined) } as unknown as AnalyticsRepository,
    );

    const dormOnly = await service.browse(BrowseQuerySchema.parse({ dorm: 'champa' }));
    expect(dormOnly.categoryCounts).toEqual({ '1': 2, '3': 1 });
    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.calls[0]![1].facets).toEqual(['categoryId']);
    expect(String(search.mock.calls[0]![1].filter)).toContain('dormBuildingId = 7');

    search.mockClear();
    const catAndDorm = await service.browse(
      BrowseQuerySchema.parse({ category: 'books', dorm: 'champa' }),
    );
    expect(catAndDorm.categoryCounts).toEqual({ '1': 2, '3': 1 });
    expect(search).toHaveBeenCalledTimes(2);
    expect(String(search.mock.calls[0]![1].filter)).toContain('categoryId = 1');
    expect(String(search.mock.calls[1]![1].filter)).not.toContain('categoryId = 1');
    expect(search.mock.calls[1]![1].facets).toEqual(['categoryId']);
    expect(search.mock.calls[1]![1].limit).toBe(0);

    search.mockClear();
    const suggestion = await service.browse(
      BrowseQuerySchema.parse({ q: 'fan', limit: 4, purpose: 'SUGGESTION' }),
    );
    expect(suggestion.categoryCounts).toBeUndefined();
    expect(search.mock.calls[0]![1].facets).toBeUndefined();
  });

  it('forwards Postgres browseFallback categoryCounts when Meilisearch is unavailable', async () => {
    const search = vi.fn(async () => {
      throw new Error('Meilisearch down');
    });
    const browseFallback = vi.fn(async () => ({
      rows: [],
      total: 4,
      categoryCounts: { '2': 4 },
    }));
    const metaRepo = {
      findCategoryIdBySlug: vi.fn(async () => undefined),
      findDormIdBySlug: vi.fn(async () => 5),
    } as unknown as MetaRepository;

    const service = new SearchService(
      {} as Db,
      { IMG_PUBLIC_BASE: 'https://img.example.com' } as Config,
      createPinoLogger('silent'),
      { search } as unknown as SearchAdapter,
      { browseFallback } as unknown as ItemsRepository,
      metaRepo,
      { insertSearchPerformed: vi.fn(async () => undefined) } as unknown as AnalyticsRepository,
    );

    const res = await service.browse(BrowseQuerySchema.parse({ dorm: 'champi' }));
    expect(res.source).toBe('database');
    expect(res.categoryCounts).toEqual({ '2': 4 });
    expect(browseFallback).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ dormBuildingId: 5, includeCategoryCounts: true }),
    );
  });
});
