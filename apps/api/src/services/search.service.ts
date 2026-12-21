import type { Db, JsonValue } from '@chula-marketplace/db';
import { quoteFilterValue } from '@chula-marketplace/search';
import {
  normalizeTags,
  type BrowseQuery,
  type BrowseResponse,
  type ItemCard,
} from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import { AppError } from '../common/app-error.ts';
import type { Config } from '../common/config.ts';
import { CONFIG, DB, PINO_LOGGER } from '../common/tokens.ts';
import { SearchAdapter, type SearchDocument } from '../data/adapters/search.adapter.ts';
import { AnalyticsRepository } from '../data/repositories/analytics.repository.ts';
import { ItemsRepository } from '../data/repositories/items.repository.ts';
import { MetaRepository } from '../data/repositories/meta.repository.ts';

interface SearchHit extends Record<string, unknown> {
  id: string;
  title: string;
  priceThb: number;
  categoryId: number;
  dormBuildingId: number | null;
  coverImageBaseUrl: string;
  sellerVerified: boolean;
  publishedAtUnix: number;
}

@Injectable()
export class SearchService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(PINO_LOGGER) private readonly logger: Logger,
    private readonly searchAdapter: SearchAdapter,
    private readonly itemsRepo: ItemsRepository,
    private readonly metaRepo: MetaRepository,
    private readonly analyticsRepo: AnalyticsRepository,
  ) {}

  async browse(query: BrowseQuery): Promise<BrowseResponse> {
    let normalizedTags: string[] | undefined;
    if (query.tags && query.tags.length > 0) {
      const res = normalizeTags(query.tags);
      if (!res.ok) {
        throw new AppError('VALIDATION_FAILED', { fields: { tags: res.reason } });
      }
      normalizedTags = res.value;
    }

    const [categoryId, dormBuildingId] = await Promise.all([
      query.category ? this.metaRepo.findCategoryIdBySlug(this.db, query.category) : Promise.resolve(undefined),
      query.dorm ? this.metaRepo.findDormIdBySlug(this.db, query.dorm) : Promise.resolve(undefined),
    ]);

    const effectiveSort =
      query.sort === 'relevance' && !query.q
        ? 'newest'
        : (query.sort ?? (query.q ? 'relevance' : 'newest'));

    const filtersMeta: Record<string, JsonValue> = {
      category: query.category ?? null,
      dorm: query.dorm ?? null,
      tags: normalizedTags ?? [],
      minPrice: query.minPrice ?? null,
      maxPrice: query.maxPrice ?? null,
      sort: effectiveSort,
    };

    const includeCategoryCounts = query.purpose !== 'SUGGESTION';

    // Unknown category or dorm slug matches no active listings.
    if ((query.category && categoryId === null) || (query.dorm && dormBuildingId === null)) {
      const empty: BrowseResponse = {
        items: [],
        page: query.page,
        limit: query.limit,
        total: 0,
        source: 'search',
        ...(includeCategoryCounts && query.dorm && dormBuildingId === null ? { categoryCounts: {} } : {}),
      };
      await this.recordSearchAnalytics(query, filtersMeta, 0, 'search');
      return empty;
    }

    const offset = (query.page - 1) * query.limit;

    // A whole minute so Meilisearch filter caching stays effective, rounded up: a listing may leave
    // results up to a minute before it expires, but never shows after (the detail page would 404).
    const nowUnix = Math.ceil(Date.now() / 60_000) * 60;
    const baseFilterClauses = [`status = "ACTIVE"`, `expiresAtUnix > ${nowUnix}`];
    if (dormBuildingId != null) baseFilterClauses.push(`dormBuildingId = ${dormBuildingId}`);
    if (query.minPrice != null) baseFilterClauses.push(`priceThb >= ${query.minPrice}`);
    if (query.maxPrice != null) baseFilterClauses.push(`priceThb <= ${query.maxPrice}`);
    if (normalizedTags && normalizedTags.length > 0) {
      baseFilterClauses.push(`tags IN [${normalizedTags.map(quoteFilterValue).join(', ')}]`);
    }
    const fullFilterClauses =
      categoryId != null ? [...baseFilterClauses, `categoryId = ${categoryId}`] : baseFilterClauses;

    const sortParam =
      effectiveSort === 'newest'
        ? ['publishedAtUnix:desc']
        : effectiveSort === 'price_asc'
          ? ['priceThb:asc', 'publishedAtUnix:desc']
          : effectiveSort === 'price_desc'
            ? ['priceThb:desc', 'publishedAtUnix:desc']
            : undefined;

    try {
      const needsSeparateFacetQuery = includeCategoryCounts && categoryId != null;
      const [result, facetQueryResult] = await Promise.all([
        this.searchAdapter.search<SearchHit>(
          query.q ?? '',
          {
            filter: fullFilterClauses.join(' AND '),
            ...(sortParam ? { sort: sortParam } : {}),
            ...(!needsSeparateFacetQuery && includeCategoryCounts ? { facets: ['categoryId'] } : {}),
            offset,
            limit: query.limit,
          },
          500,
        ),
        needsSeparateFacetQuery
          ? this.searchAdapter.search<SearchHit>(
              query.q ?? '',
              {
                filter: baseFilterClauses.join(' AND '),
                facets: ['categoryId'],
                limit: 0,
              },
              500,
            )
          : Promise.resolve(null),
      ]);

      const items: ItemCard[] = result.hits.map((hit) => ({
        id: hit.id,
        title: hit.title,
        priceThb: hit.priceThb,
        categoryId: hit.categoryId,
        dormBuildingId: hit.dormBuildingId,
        coverImageBaseUrl: hit.coverImageBaseUrl,
        sellerVerified: hit.sellerVerified,
        publishedAt: new Date(hit.publishedAtUnix * 1000).toISOString(),
      }));
      const total = result.estimatedTotalHits ?? items.length;
      const rawDistribution =
        (facetQueryResult ?? result).facetDistribution?.['categoryId'];
      let categoryCounts: Record<string, number> | undefined;
      if (includeCategoryCounts && rawDistribution) {
        categoryCounts = {};
        for (const [key, value] of Object.entries(rawDistribution)) {
          categoryCounts[key] = Number(value);
        }
      }

      await this.recordSearchAnalytics(query, filtersMeta, total, 'search');
      return {
        items,
        page: query.page,
        limit: query.limit,
        total,
        source: 'search',
        ...(categoryCounts ? { categoryCounts } : {}),
      };
    } catch (error) {
      this.logger.warn(
        { err: error instanceof Error ? error.message : String(error), hasQuery: Boolean(query.q) },
        'Meilisearch query failed or timed out',
      );
      if (query.q) {
        throw new AppError('SEARCH_UNAVAILABLE');
      }

      const fallback = await this.itemsRepo.browseFallback(this.db, {
        categoryId: categoryId ?? undefined,
        dormBuildingId: dormBuildingId ?? undefined,
        minPrice: query.minPrice,
        maxPrice: query.maxPrice,
        tags: normalizedTags,
        sort: effectiveSort,
        limit: query.limit,
        offset,
        includeCategoryCounts,
      });

      const imgBase = this.config.IMG_PUBLIC_BASE.replace(/\/$/, '');
      const items: ItemCard[] = fallback.rows.map((row) => ({
        id: row.id,
        title: row.title,
        priceThb: row.priceThb,
        categoryId: row.categoryId,
        dormBuildingId: row.dormBuildingId,
        coverImageBaseUrl: row.coverImageId ? `${imgBase}/items/${row.id}/${row.coverImageId}` : '',
        sellerVerified: row.sellerVerified,
        publishedAt: row.publishedAt.toISOString(),
      }));

      await this.recordSearchAnalytics(query, filtersMeta, fallback.total, 'database');
      return {
        items,
        page: query.page,
        limit: query.limit,
        total: fallback.total,
        source: 'database',
        ...(fallback.categoryCounts ? { categoryCounts: fallback.categoryCounts } : {}),
      };
    }
  }

  /**
   * Idempotent SEARCH_SYNC handler: reads the authoritative current row from Postgres
   * and upserts it when live, or deletes it from Meilisearch otherwise.
   */
  async syncItem(itemId: string): Promise<void> {
    const row = await this.itemsRepo.findForSearchDoc(this.db, itemId);
    if (!row || row.status !== 'ACTIVE' || row.expiresAt <= new Date() || !row.coverImageId) {
      await this.searchAdapter.deleteDocument(itemId);
      return;
    }

    const imgBase = this.config.IMG_PUBLIC_BASE.replace(/\/$/, '');
    const doc: SearchDocument = {
      id: row.id,
      title: row.title,
      description: row.description,
      tags: row.tags,
      priceThb: row.priceThb,
      categoryId: row.categoryId,
      dormBuildingId: row.dormBuildingId,
      status: row.status,
      expiresAtUnix: Math.floor(row.expiresAt.getTime() / 1000),
      publishedAtUnix: Math.floor(row.publishedAt.getTime() / 1000),
      sellerVerified: row.sellerVerified,
      coverImageBaseUrl: `${imgBase}/items/${row.id}/${row.coverImageId}`,
    };
    await this.searchAdapter.upsert([doc]);
  }

  private async recordSearchAnalytics(
    query: BrowseQuery,
    filters: Record<string, JsonValue>,
    resultCount: number,
    source: 'search' | 'database',
  ): Promise<void> {
    // Follow-up suggestion queries for empty results do not double-count in analytics.
    if (query.purpose === 'SUGGESTION') return;
    try {
      await this.analyticsRepo.insertSearchPerformed(this.db, {
        q: query.q ?? null,
        filters,
        resultCount,
        source,
      });
    } catch (error) {
      this.logger.warn(
        { err: error instanceof Error ? error.message : String(error) },
        'Failed to write SEARCH_PERFORMED analytics row',
      );
    }
  }
}
