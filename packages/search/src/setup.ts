// Meilisearch setup, safe to run again: creates the `items` index, applies settings.json
// and makes sure the API's two scoped keys exist. Only this setup uses the master key.
import { Meilisearch, MeilisearchApiError, type Settings } from 'meilisearch';
import settings from '../settings.json' with { type: 'json' };

export const INDEX_UID = 'items';

export const INDEX_SETTINGS = settings as Settings;

/**
 * The API's keys. Fixed UIDs make setup idempotent: Meilisearch derives a key's value from its UID
 * and the master key, so the same master key always yields the same key values.
 */
export const API_KEYS = {
  /** Used by GET /items and the empty-search suggestion. */
  search: {
    uid: '6f0d3a8e-41c2-4b7e-9a55-2c8e1f4b7d01',
    name: 'marketplace-api-search',
    actions: ['search'],
  },
  /** Used by the SEARCH_SYNC handler, the API's startup settings update, the nightly reconcile and reindex. */
  write: {
    uid: '0b9e7c41-5d2a-4f63-8e1b-7a4c9d2e6f02',
    name: 'marketplace-api-write',
    actions: ['documents.add', 'documents.get', 'documents.delete', 'settings.update', 'tasks.get'],
  },
} as const;

export interface SearchKeys {
  searchKey: string;
  writeKey: string;
}

function isNotFound(error: unknown): boolean {
  return error instanceof MeilisearchApiError && error.response.status === 404;
}

const SETUP_TASK_WAIT_OPTIONS = { timeout: 120_000, interval: 50 };

/** Runs with a client holding the master key. Returns the values of the API's two keys. */
export async function setupSearch(master: Meilisearch): Promise<SearchKeys> {
  try {
    await master.getIndex(INDEX_UID);
  } catch (error) {
    if (!isNotFound(error)) throw error;
    const createTask = await master
      .createIndex(INDEX_UID, { primaryKey: 'id' })
      .waitTask(SETUP_TASK_WAIT_OPTIONS);
    if (createTask.status !== 'succeeded') {
      throw new Error(`Creating index "${INDEX_UID}" failed: ${JSON.stringify(createTask.error)}`);
    }
  }
  const task = await master
    .index(INDEX_UID)
    .updateSettings(INDEX_SETTINGS)
    .waitTask(SETUP_TASK_WAIT_OPTIONS);
  if (task.status !== 'succeeded') {
    throw new Error(`Applying settings.json failed: ${JSON.stringify(task.error)}`);
  }

  const values: Partial<Record<keyof typeof API_KEYS, string>> = {};
  for (const [role, def] of Object.entries(API_KEYS) as [keyof typeof API_KEYS, (typeof API_KEYS)[keyof typeof API_KEYS]][]) {
    let key;
    try {
      key = await master.getKey(def.uid);
    } catch (error) {
      if (!isNotFound(error)) throw error;
      key = await master.createKey({
        uid: def.uid,
        name: def.name,
        actions: [...def.actions],
        indexes: [INDEX_UID],
        expiresAt: null,
      });
    }
    const granted = [...key.actions].sort().join(',');
    if (granted !== [...def.actions].sort().join(',')) {
      // Keys can't change their actions after creation: delete it and run setup again.
      throw new Error(`Key ${def.name} has actions [${granted}] but setup expects [${def.actions.join(', ')}]`);
    }
    values[role] = key.key;
  }
  return { searchKey: values.search!, writeKey: values.write! };
}
