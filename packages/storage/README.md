# @chula-marketplace/storage

Garage, the S3-compatible store that holds listing photos and profile photos on the home server. This package has its configuration, the one-time bucket and key setup, a test helper for other packages, and tests that check Garage does what the design relies on.

## Layout

```text
garage.toml        single-node config used by production, local development and the tests
src/setup.ts       setupGarage(): layout, the marketplace-api key, both buckets, the public website alias (safe to re-run)
src/testing.ts     startStorage(): a Garage container set up the same way; exported as @chula-marketplace/storage/testing
scripts/setup.ts   runs setupGarage() against the local stack (part of pnpm dev:setup)
tests/             what the design relies on, checked against a real Garage
```

## Buckets

| Bucket | Access | Contents |
| :--- | :--- | :--- |
| `uploads` | Private; browsers upload with presigned POST. The API adds a 1-day expiry rule and a CORS rule at startup | Raw uploads, `{userId}/{uploadId}` |
| `images` | Private over S3; public read through the website endpoint for `Host: img.<domain>`, which never lists | `items/{itemId}/{imageId}-full.webp`, `-thumb.webp`, `avatars/{avatarId}.webp` |

## What the tests check

* Setup can run again without changing anything.
* The API key reaches both buckets, lists uploads by user prefix, and deleting a missing key counts as success (so purge retries are safe).
* Garage accepts the expiry and CORS rules. The upload preflight succeeds only for the web origin.
* Presigned POST: an upload signed for `https://upload.<domain>` but received directly (as through the tunnel) works. Files over 3 MB, empty files, another Content-Type, another key, and expired slots are refused, and nothing is stored.
* The website endpoint serves listing images and profile photos for the image host only. It never lists the bucket, never serves raw uploads, and anonymous S3 API requests get nothing.

Garage refuses a broken upload policy with HTTP 400, where AWS says 403, so the web app should treat any 4xx from an upload as "upload refused".

## Using it from another package

```ts
import { startStorage } from '@chula-marketplace/storage/testing';

const storage = await startStorage();   // Garage container with buckets, key and website alias
const s3 = storage.s3();                // configured like the API's client (region garage, path-style)
```

Add `"@chula-marketplace/storage": "workspace:*"` to that package's `devDependencies`.

## Production

* Garage reads its RPC secret from the environment: `GARAGE_RPC_SECRET_FILE` pointing at a `chmod 600` file in production, `GARAGE_RPC_SECRET` locally.
* `setupGarage()` imports the key from `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` instead of creating one, so `.env.api` and Garage always agree. Production uses `capacity: '200G'`.
* The image tag (`dxflrs/garage:v2.6.0`) is in `src/testing.ts` and the root `docker-compose.yml`; change both together.
