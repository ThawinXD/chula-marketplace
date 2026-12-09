# @chula-marketplace/search

Meilisearch, the search index behind `/search` and `/browse`. It holds a copy of live listings, rebuilt from Postgres at any time and never backed up. This package has the index settings, the setup that creates the index and the API's two scoped keys, a test helper for other packages, and tests that check Thai search behaves as the design expects.

## Layout

```text
settings.json      index settings for "items"; the API also applies them at startup
src/setup.ts       setupSearch(): index, settings and the two scoped keys (safe to re-run)
src/filter.ts      quoteFilterValue(): quotes tag names inside filter expressions
src/testing.ts     startSearch(): a Meilisearch container set up the same way; exported as @chula-marketplace/search/testing
scripts/setup.ts   runs setupSearch() against the local stack and prints the API's keys (part of pnpm dev:setup)
tests/             what the design relies on, checked against a real Meilisearch
```

## API keys

Only setup uses the master key. The API holds two keys, each limited to the `items` index:

| Key | Actions | Used by |
| :--- | :--- | :--- |
| `MEILI_SEARCH_KEY` | `search` | `GET /items`, the empty-search suggestion |
| `MEILI_WRITE_KEY` | `documents.add`, `documents.get`, `documents.delete`, `settings.update`, `tasks.get` | `SEARCH_SYNC`, settings at startup, the nightly reconcile (which pages through document IDs), reindex |

The keys have fixed UIDs, so the same master key always gives the same key values and setup can run again.

## What the tests check

* Setup applies `settings.json`, and running it again gives the same keys.
* Thai, English and mixed queries find the right listing first, for example "พัดลม Hatari 16 นิ้ว" for `พัดลม`, `hatari`, `Hatari 16` and `พัดลม hatari`. `ตู้เย็น` doesn't match `ตู้เสื้อผ้า`. This is why `eng` stays in `localizedAttributes`.
* Words in the description match, but the description is never returned. Hits contain only the displayed attributes.
* The live filter (`status = "ACTIVE" AND expiresAtUnix > now`) hides expired, sold and held listings.
* Category, dorm, price and tag filters work, including a tag containing quotes and a backslash.
* Sorting by newest and by price works.
* The search key can only search. The write key can sync and list documents but not search. Neither can touch another index.

## Using it from another package

```ts
import { startSearch } from '@chula-marketplace/search/testing';

const search = await startSearch();           // Meilisearch container with the index, settings and keys
const reader = search.client(search.searchKey);
```

Add `"@chula-marketplace/search": "workspace:*"` to that package's `devDependencies`.

## Production

* Run the setup once with the master key, then give the API only `MEILI_SEARCH_KEY` and `MEILI_WRITE_KEY`.
* A key's actions can't change after it's created. To change them, delete the key and run setup again; it then gets the same value back.
* The image tag (`getmeili/meilisearch:v1.60.0`) is in `src/testing.ts` and the root `docker-compose.yml`; change both together.
