// Exported as @chula-marketplace/search/testing, so the API's integration tests run against the
// same Meilisearch version, settings and scoped keys as production.
import { randomBytes } from 'node:crypto';
import { Meilisearch } from 'meilisearch';
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';
import { setupSearch, type SearchKeys } from './setup.ts';

/** Keep in step with the image tag in the dev docker-compose.yml and production compose. */
export const MEILISEARCH_IMAGE = 'getmeili/meilisearch:v1.60.0';

export interface TestSearch extends SearchKeys {
  container: StartedTestContainer;
  url: string;
  masterKey: string;
  /** A client using the given key (the search or write key, as the API would). */
  client(apiKey: string): Meilisearch;
}

export async function startSearch(): Promise<TestSearch> {
  const masterKey = randomBytes(32).toString('hex');
  const container = await new GenericContainer(MEILISEARCH_IMAGE)
    .withEnvironment({ MEILI_MASTER_KEY: masterKey, MEILI_ENV: 'production', MEILI_NO_ANALYTICS: 'true' })
    .withExposedPorts(7700)
    .withWaitStrategy(Wait.forHttp('/health', 7700).forStatusCode(200))
    .start();
  const url = `http://${container.getHost()}:${container.getMappedPort(7700)}`;
  const client = (apiKey: string) => new Meilisearch({ host: url, apiKey });
  const keys = await setupSearch(client(masterKey));
  return { container, url, masterKey, client, ...keys };
}
