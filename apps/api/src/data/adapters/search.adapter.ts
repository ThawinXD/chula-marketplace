import { INDEX_SETTINGS, INDEX_UID } from '@chula-marketplace/search';
import { Inject, Injectable } from '@nestjs/common';
import {
  Meilisearch,
  type EnqueuedTaskPromise,
  type SearchParams,
  type SearchResponse,
  type Task,
  type WaitOptions,
} from 'meilisearch';
import type { Config } from '../../common/config.ts';
import { CONFIG } from '../../common/tokens.ts';

const REINDEX_TASK_WAIT_OPTIONS: WaitOptions = { timeout: 120_000, interval: 50 };
const DELETE_BATCH_SIZE = 1000;
// Every request to Meilisearch gives up after this long. The outbox handles one row at a time, so a
// Meilisearch that accepts connections but stops answering would otherwise hold up every email and
// admin alert queued behind a search sync.
const MEILI_REQUEST_TIMEOUT_MS = 10_000;

async function waitForTaskSuccess(
  taskPromise: Pick<EnqueuedTaskPromise, 'waitTask'>,
  action: string,
  allowedErrorCodes: readonly string[] = [],
  waitOptions: WaitOptions = REINDEX_TASK_WAIT_OPTIONS,
): Promise<Task> {
  const task = await taskPromise.waitTask(waitOptions);
  if (task.status === 'succeeded') return task;
  const errorCode = task.error?.code;
  if (errorCode && allowedErrorCodes.includes(errorCode)) return task;
  throw new Error(
    `Meilisearch ${action} task ${task.uid} finished with status "${task.status}": ${JSON.stringify(task.error)}`,
  );
}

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
    this.searchClient = new Meilisearch({
      host: config.MEILI_URL,
      apiKey: config.MEILI_SEARCH_KEY,
      timeout: MEILI_REQUEST_TIMEOUT_MS,
    });
    this.writeClient = new Meilisearch({
      host: config.MEILI_URL,
      apiKey: config.MEILI_WRITE_KEY,
      timeout: MEILI_REQUEST_TIMEOUT_MS,
    });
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
    for (let i = 0; i < itemIds.length; i += DELETE_BATCH_SIZE) {
      await this.writeClient.index(INDEX_UID).deleteDocuments(itemIds.slice(i, i + DELETE_BATCH_SIZE));
    }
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
   *   snapshots existing IDs, upserts all live documents in batches, and then deletes only stale IDs
   *   so the live index is never emptied during rebuild or left truncated on mid-rebuild failure.
   */
  async rebuildIndex(batches: AsyncIterable<SearchDocument[]>): Promise<number> {
    if (this.masterKey) {
      const adminClient = new Meilisearch({
        host: this.meiliUrl,
        apiKey: this.masterKey,
        timeout: MEILI_REQUEST_TIMEOUT_MS,
      });
      const tempUid = `${INDEX_UID}_new`;

      await waitForTaskSuccess(
        adminClient.createIndex(INDEX_UID, { primaryKey: 'id' }),
        `createIndex(${INDEX_UID})`,
        ['index_already_exists'],
      );
      await waitForTaskSuccess(
        adminClient.deleteIndex(tempUid),
        `deleteIndex(${tempUid})`,
        ['index_not_found'],
      );
      await waitForTaskSuccess(
        adminClient.createIndex(tempUid, { primaryKey: 'id' }),
        `createIndex(${tempUid})`,
      );

      let swapped = false;
      try {
        const tempIndex = adminClient.index(tempUid);
        await waitForTaskSuccess(
          tempIndex.updateSettings(INDEX_SETTINGS),
          `updateSettings(${tempUid})`,
        );

        let totalDocs = 0;
        for await (const batch of batches) {
          if (batch.length === 0) continue;
          await waitForTaskSuccess(
            tempIndex.addDocuments(batch, { primaryKey: 'id' }),
            `addDocuments(${tempUid})`,
          );
          totalDocs += batch.length;
        }

        await waitForTaskSuccess(
          adminClient.swapIndexes([{ indexes: [INDEX_UID, tempUid], rename: false }]),
          `swapIndexes(${INDEX_UID}, ${tempUid})`,
        );
        swapped = true;

        await waitForTaskSuccess(
          adminClient.deleteIndex(tempUid),
          `deleteIndex(${tempUid})`,
          ['index_not_found'],
        );
        return totalDocs;
      } catch (error) {
        if (!swapped) {
          await adminClient
            .deleteIndex(tempUid)
            .waitTask(REINDEX_TASK_WAIT_OPTIONS)
            .catch(() => undefined);
        }
        throw error;
      }
    }

    const index = this.writeClient.index(INDEX_UID);
    await waitForTaskSuccess(index.updateSettings(INDEX_SETTINGS), `updateSettings(${INDEX_UID})`);

    // Snapshot indexed IDs before upserting so concurrent publishes aren't removed,
    // and defer stale-document deletion until every live batch has succeeded.
    const existingIds = await this.listAllDocumentIds();
    const liveIds = new Set<string>();
    let totalDocs = 0;
    for await (const batch of batches) {
      if (batch.length === 0) continue;
      await waitForTaskSuccess(
        index.addDocuments(batch, { primaryKey: 'id' }),
        `addDocuments(${INDEX_UID})`,
      );
      for (const doc of batch) {
        liveIds.add(doc.id);
      }
      totalDocs += batch.length;
    }

    const staleIds = [...new Set(existingIds)].filter((id) => !liveIds.has(id));
    for (let i = 0; i < staleIds.length; i += DELETE_BATCH_SIZE) {
      await waitForTaskSuccess(
        index.deleteDocuments(staleIds.slice(i, i + DELETE_BATCH_SIZE)),
        `deleteDocuments(${INDEX_UID})`,
      );
    }
    return totalDocs;
  }
}
