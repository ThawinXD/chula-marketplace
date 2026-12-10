import { INDEX_SETTINGS, INDEX_UID } from '@chula-marketplace/search';
import { Inject, Injectable } from '@nestjs/common';
import { Meilisearch, type SearchParams, type SearchResponse } from 'meilisearch';
import type { Config } from '../../common/config.ts';
import { CONFIG } from '../../common/tokens.ts';

export interface SearchDocument {
  id: string;
  title: string;
  description: string;
  tags: string[];
  priceThb: number;
  categoryId: number;
  dormBuildingId: number | null;
  status: string;
  expiresAtUnix: number;
  publishedAtUnix: number;
  sellerVerified: boolean;
  coverImageBaseUrl: string;
}

/**
 * Dual-key Meilisearch adapter: searchClient uses the search-only key,
 * while writeClient uses the write key scoped to the items index.
 */
@Injectable()
export class SearchAdapter {
  private readonly searchClient: Meilisearch;
  private readonly writeClient: Meilisearch;

  constructor(@Inject(CONFIG) config: Config) {
    this.searchClient = new Meilisearch({ host: config.MEILI_URL, apiKey: config.MEILI_SEARCH_KEY });
    this.writeClient = new Meilisearch({ host: config.MEILI_URL, apiKey: config.MEILI_WRITE_KEY });
  }

  /** Applies the canonical index settings idempotently at API startup. */
  async ensureSettings(): Promise<void> {
    await this.writeClient.index(INDEX_UID).updateSettings(INDEX_SETTINGS);
  }

  async isHealthy(): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1_500);
      try {
        return await this.searchClient.isHealthy();
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return false;
    }
  }

  async search<T extends Record<string, unknown>>(
    query: string,
    params: SearchParams,
    timeoutMs = 500,
  ): Promise<SearchResponse<T>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await this.searchClient
        .index<T>(INDEX_UID)
        .search(query, params, { signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async upsert(documents: SearchDocument[]): Promise<void> {
    if (documents.length === 0) return;
    await this.writeClient.index(INDEX_UID).addDocuments(documents, { primaryKey: 'id' });
  }

  async deleteDocument(itemId: string): Promise<void> {
    await this.writeClient.index(INDEX_UID).deleteDocument(itemId);
  }
}
