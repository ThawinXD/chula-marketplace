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
  private readonly meiliUrl: string;
  private readonly masterKey: string | undefined;

  constructor(@Inject(CONFIG) config: Config) {
    this.meiliUrl = config.MEILI_URL;
    this.masterKey = config.MEILI_MASTER_KEY;
    this.searchClient = new Meilisearch({ host: config.MEILI_URL, apiKey: config.MEILI_SEARCH_KEY });
    this.writeClient = new Meilisearch({ host: config.MEILI_URL, apiKey: config.MEILI_WRITE_KEY });
  }

  /** Applies the canonical index settings idempotently at API startup. */
  async ensureSettings(): Promise<void> {
    await this.writeClient.index(INDEX_UID).updateSettings(INDEX_SETTINGS);
  }

  async isHealthy(): Promise<boolean> {
    try {
      const base = this.meiliUrl.endsWith('/') ? this.meiliUrl : `${this.meiliUrl}/`;
      const response = await fetch(new URL('health', base), {
        signal: AbortSignal.timeout(1_500),
      });
      if (!response.ok) return false;
      const body = (await response.json()) as { status?: unknown };
      return body.status === 'available';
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

  async deleteDocuments(itemIds: readonly string[]): Promise<void> {
    if (itemIds.length === 0) return;
    await this.writeClient.index(INDEX_UID).deleteDocuments([...itemIds]);
  }

  /** Pages through every document ID currently indexed in Meilisearch (used by nightly reconcile). */
  async listAllDocumentIds(pageSize = 1000): Promise<string[]> {
    const ids: string[] = [];
    let offset = 0;
    while (true) {
      const page = await this.writeClient.index<{ id: string }>(INDEX_UID).getDocuments({
        fields: ['id'],
        limit: pageSize,
        offset,
      });
      for (const doc of page.results) {
        if (typeof doc.id === 'string') ids.push(doc.id);
      }
      if (page.results.length < pageSize) break;
      offset += page.results.length;
    }
    return ids;
  }

  /**
   * Full index rebuild used by the reindex CLI job:
   * - When MEILI_MASTER_KEY is present: creates `items_new`, applies canonical settings, loads
   *   all live documents in batches, atomically swaps `items` <-> `items_new`, and deletes `items_new`.
   * - When only MEILI_WRITE_KEY is available (e.g. inside the `api` container): updates settings,
   *   clears `items`, and reloads all live documents in batches.
   */
  async rebuildIndex(batches: AsyncIterable<SearchDocument[]>): Promise<number> {
    if (this.masterKey) {
      const adminClient = new Meilisearch({ host: this.meiliUrl, apiKey: this.masterKey });
      const tempUid = `${INDEX_UID}_new`;

      await adminClient.createIndex(INDEX_UID, { primaryKey: 'id' }).waitTask();
      await adminClient.deleteIndex(tempUid).waitTask();
      await adminClient.createIndex(tempUid, { primaryKey: 'id' }).waitTask();

      const tempIndex = adminClient.index(tempUid);
      await tempIndex.updateSettings(INDEX_SETTINGS).waitTask();

      let totalDocs = 0;
      for await (const batch of batches) {
        if (batch.length === 0) continue;
        await tempIndex.addDocuments(batch, { primaryKey: 'id' }).waitTask();
        totalDocs += batch.length;
      }

      await adminClient.swapIndexes([{ indexes: [INDEX_UID, tempUid], rename: false }]).waitTask();
      await adminClient.deleteIndex(tempUid).waitTask();
      return totalDocs;
    }

    const index = this.writeClient.index(INDEX_UID);
    await index.updateSettings(INDEX_SETTINGS).waitTask();
    await index.deleteAllDocuments().waitTask();
    let totalDocs = 0;
    for await (const batch of batches) {
      if (batch.length === 0) continue;
      await index.addDocuments(batch, { primaryKey: 'id' }).waitTask();
      totalDocs += batch.length;
    }
    return totalDocs;
  }
}
