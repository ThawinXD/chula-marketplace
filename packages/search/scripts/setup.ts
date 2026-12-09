// Sets up Meilisearch: the items index, settings.json and the API's two scoped keys. Safe to run again.
//   node --env-file=.env packages/search/scripts/setup.ts      (from the repository root)
// Reads MEILI_URL and MEILI_MASTER_KEY, and prints the two keys the API needs.
import { Meilisearch } from 'meilisearch';
import { setupSearch } from '../src/setup.ts';

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env (pnpm dev:env) and run from the repository root.`);
  return value;
}

const master = new Meilisearch({ host: env('MEILI_URL'), apiKey: env('MEILI_MASTER_KEY') });
for (let attempt = 1; !(await master.isHealthy()); attempt++) {
  if (attempt === 30) throw new Error(`Meilisearch at ${env('MEILI_URL')} is not answering`);
  await new Promise((resolve) => setTimeout(resolve, 1000));
}

const { searchKey, writeKey } = await setupSearch(master);
console.log('Meilisearch is ready: index "items" with settings.json. Keys for the API:');
console.log(`MEILI_SEARCH_KEY=${searchKey}`);
console.log(`MEILI_WRITE_KEY=${writeKey}`);
