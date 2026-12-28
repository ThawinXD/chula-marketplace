# infra

The home server's production setup: one Docker Compose project, `marketplace`. The server keeps a checkout of this repository at `/srv/marketplace` and runs every command below from `/srv/marketplace/infra`. The server runs Linux, so these commands are for bash. The tests run on any system (see [Tests](#tests)).

| File | What it does |
| :--- | :--- |
| `docker-compose.yml` | PostgreSQL 17, Garage, Meilisearch, the API, `cloudflared`, and the `migrate`, `backup`, and `nightly` jobs. No service publishes a port to the host. Services on the `backend` network alone have no internet access |
| `init-secrets.sh` | Creates the secret files below with random values and `chmod 600`. Never overwrites a file that exists |
| `cron/marketplace` | The crontab: `hourly`, `nightly`, the nightly backup, and erasure backups every 15 minutes |
| `bin/deploy.sh` | Pulls the release's `api` and `backup` images, checks out its commit, takes a `pre-deploy` backup, applies migrations, starts `api` and rolls back automatically if health checks fail |
| `bin/install-cron.sh` | Installs the crontab as `/etc/cron.d/marketplace`, with this checkout's path and your user |
| `bin/alert-on-fail` | Runs a scheduled job, keeps its output in `logs/`, and alerts on failure |
| `bin/notify` | Posts an alert to the admin's Discord webhook |
| `bin/backup-freshness.sh` | The off-server check that backups keep arriving; GitHub Actions runs it daily |
| `bin/setup-stores.sh` | Sets up Postgres, Garage and Meilisearch for the API from `.env.api`; safe to run again |
| `bin/db-access.sh` | Opens the database to DBeaver for a few hours, on the server's loopback address only |
| `backup/Dockerfile` | The backup image: `pg_dump`, `pg_restore` and `psql` from Postgres 17, and restic |
| `backup/backup.sh` | Dumps the database into the restic repository. Nightly runs also prune and check |
| `backup/restore.sh` | Replaces the database with a snapshot, all or nothing |
| `tests/` | Tests against real containers |

**Not here yet:** staging.

## Secret files

All are created by `init-secrets.sh`, `chmod 600`, and ignored by git. Never commit or copy them off the server, except the restic password (below).

| File | Holds |
| :--- | :--- |
| `.env.postgres` | The `app_owner` password |
| `.env.meili` | The Meilisearch master key |
| `.env.backup` | `PG_OWNER_URL`, `RESTIC_REPOSITORY` and the backup bucket key (filled in by hand) |
| `.env.owner` | `DATABASE_URL_OWNER`: Postgres as `app_owner`, for `migrate` |
| `.env.api` | The API's settings. Generated: the `app_api` password, the internal token, the Garage key. `CHANGE_ME`: your domain, the Google client ID. `setup-stores.sh` adds the Meilisearch keys. Filled in by hand when you use them: the Cloudflare purge token (see Cache purge token) and the email settings (see Email (Resend)) |
| `.env.alerts` | `ADMIN_ALERT_WEBHOOK_URL`, the Discord webhook for alerts (filled in by hand) |
| `.env.cloudflared` | `TUNNEL_TOKEN`, the Cloudflare Tunnel's token (filled in by hand) |
| `secrets/garage_rpc_secret` | Garage's cluster secret. Garage refuses to start if the file is readable by anyone but its owner |
| `secrets/restic_password` | Encrypts every backup |

**The restic password can't be reissued.** Without it every backup is unreadable. Copy it into the break-glass record as soon as `init-secrets.sh` creates it: the maintainers' shared password-manager vault, and a sealed paper copy kept somewhere else. Both copies must change the same day the password changes.

## First start

```bash
cd /srv/marketplace/infra
bash init-secrets.sh
# Fill in RESTIC_REPOSITORY and the bucket key in .env.backup (see Backup bucket),
# and the Discord webhook URL in .env.alerts (see Schedule and alerts).
docker compose up -d --wait postgres garage meilisearch
docker compose run --rm migrate                 # create the schema (see Migrations)
# Replace the CHANGE_ME values in .env.api (see Store setup).
bash bin/setup-stores.sh                        # Garage and Meilisearch for the API
docker compose --profile jobs build backup      # or pull a release tag with deploy.sh
docker compose run --rm backup restic init      # once: creates the encrypted repository
docker compose run --rm backup                  # a first backup
bash bin/deploy.sh <commit-sha>                 # pull, pre-deploy backup, migrate, start api
bash bin/install-cron.sh                        # schedule the backups (asks for sudo)
```

The tunnel comes later, once there's something to serve (see Tunnel).

## Store setup

`bin/setup-stores.sh` prepares the stores for the API from the values in `.env.api`. It runs the same steps as the packages' setup code that the local stack uses (`pnpm dev:setup`), through `docker compose exec`, so the server needs no Node.js and no open ports. It is safe to run again.

| Store | What it sets up |
| :--- | :--- |
| Postgres | Gives `app_api` the password in `DATABASE_URL`. The password goes in through the environment, never on a command line |
| Garage | This node's storage (`GARAGE_CAPACITY`, default `200G`), the API's key from `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`, the `uploads` and `images` buckets, and public reads of `images` through the website endpoint for the host in `IMG_PUBLIC_BASE` |
| Meilisearch | The `items` index with `packages/search/settings.json`, and the API's two keys: one that can only search, and one that can write. It writes their values into `.env.api`, never to the screen. The master key never leaves the Meilisearch container |

```bash
cd /srv/marketplace/infra
bash init-secrets.sh                 # once: creates .env.api (existing files untouched)
nano .env.api                        # replace each CHANGE_ME: your domain, the Google client ID
docker compose run --rm migrate      # the app_api role comes from the migrations
bash bin/setup-stores.sh
```

The API applies the `uploads` bucket's CORS and expiry rules itself when it starts. A test keeps this script's buckets, key name and Meilisearch key definitions identical to the packages' setup code.


## Migrations

The `migrate` service applies the migrations in this checkout's `packages/db/migrations`, as `app_owner`. It runs dbmate from its official image, at the version in `pnpm-lock.yaml`, which the tests use (a test fails if the two drift apart). The server needs no Node.js or pnpm.

```bash
cd /srv/marketplace                  # your checkout
git pull                             # brings the new migrations
cd infra
docker compose run --rm -e BACKUP_TAG=pre-deploy backup   # a backup first, so a bad migration can be undone
docker compose run --rm migrate status                     # what's applied and what's pending
docker compose run --rm migrate                            # apply the pending ones
```

* Each migration runs in a transaction of its own: a failing one changes nothing and stops the run. Running `migrate` again is safe; it applies only what's still pending.
* The first run on an empty database creates the whole schema and the `app_api` role. That role has no password until the API is deployed (`ALTER ROLE app_api PASSWORD ...`).
* Migrations must stay compatible with the API version that's running, because the API keeps running while they apply.
* To undo one, prefer restoring the `pre-deploy` snapshot (see Restore). `docker compose run --rm migrate rollback` undoes only the newest migration, and can drop data.
* `bin/deploy.sh <commit-sha>` checks out the release commit and runs these steps automatically (see Deploy).

## Deploy

CI builds and pushes `ghcr.io/thawinxd/marketplace-api:<sha>` and `ghcr.io/thawinxd/marketplace-backup:<sha>` on every push to `main` after all checks pass. To deploy a commit on the server:

```bash
cd /srv/marketplace/infra
bash bin/deploy.sh <commit-sha>
```

The script refuses a dirty working tree or unconfigured `.env.api`, then:
1. Pulls `api` and `backup` for `API_TAG=<sha>` before touching git or the database.
2. Checks out `<sha>` (detached `HEAD`) so `packages/db/migrations` and `infra/docker-compose.yml` match the image.
3. Takes a `pre-deploy` backup under `/tmp/mp-backup.lock`; if it fails, aborts before any migration runs.
4. Runs pending database migrations as `app_owner`.
5. Records `API_TAG=<sha>` in `infra/.env`, starts `api` and waits for `/v1/health` to report `db` and `storage` as `ok`. If the new container fails health checks, `deploy.sh` restores the previous `API_TAG` and restarts the previous `api` container automatically.

To roll back by hand, run `bash bin/deploy.sh <previous-sha>`. If a migration damaged data, restore the `pre-deploy` snapshot first (see Restore).

On your laptop, `pnpm migrate` does the same against the local stack (see the main README).

## Backups

`docker compose run --rm backup` takes a `nightly` snapshot, then:
* forgets snapshots older than 21 days and prunes their data completely (`--max-unused 0`);
* reads back 5% of the repository to check it.

`BACKUP_TAG=pre-deploy` takes a snapshot only, so a deploy stays quick.

`BACKUP_TAG=erasure` runs every 15 minutes. It backs up only if an account was erased since the newest snapshot, and it doesn't prune. If the server's disk died, a restore would only have the snapshots, and an erasure newer than all of them would be undone; this keeps that to the last 15 minutes or so. An erasure up to 5 minutes before the newest snapshot also counts, because it may have committed after that dump started.

The `backup` service mounts a `restic_cache` volume (`/var/cache/restic`) holding both restic's metadata cache and a per-repository `last-backup-*` timestamp file. On idle `erasure` ticks, `backup.sh` checks Postgres against that local timestamp first so it makes zero B2 calls when no new erasure occurred; when a check must hit B2 (first run, missing stamp, or a newer erasure), it uses `restic snapshots --no-lock`.

All three kinds count towards the same 21 days.

* restic runs `pg_dump` itself and saves a snapshot only if the dump succeeds, so a half-finished dump never becomes the newest backup.
* Every snapshot has host `marketplace` and file `/marketplace.dump`. restic applies retention per host and path, so a new name per run would mean nothing is ever pruned.
* Photos in Garage and the Meilisearch index are not backed up. The index is rebuilt from Postgres.

```bash
docker compose run --rm backup restic snapshots          # list snapshots
docker compose run --rm -e BACKUP_TAG=pre-deploy backup  # a backup that doesn't prune
docker compose run --rm -e BACKUP_TAG=erasure backup     # what cron runs every 15 minutes
```

Cron runs both on a schedule (see Schedule and alerts).

### Backup bucket

Use Backblaze B2: the bucket must keep earlier versions of files, and accept a key that can hide a file but not destroy a version.

| Setting | Value |
| :--- | :--- |
| Bucket type | **Private** (`allPrivate`). Never public: every download needs a key |
| Default encryption | On. Harmless; restic already encrypts everything before upload |
| Object Lock | **Off.** It would block restic's own clean-up, and can't be turned off once on |
| Lifecycle rule | `daysFromHidingToDeleting: 7` on the whole bucket |
| Server's key (`.env.backup`) | This bucket only: `listBuckets`, `listAllBucketNames`, `listFiles`, `readFiles`, `writeFiles`. **Never `deleteFiles`** |
| Monitor key (GitHub Actions secret, for the freshness check) | This bucket only: `listBuckets`, `listAllBucketNames`, `listFiles` |
| `RESTIC_REPOSITORY` | `s3:https://s3.<region>.backblazeb2.com/<bucket>` |
| Account login | Never on the server; kept in the break-glass record |

B2 turns a delete by name (which is all restic does) into a hide marker, and that needs only `writeFiles`. `deleteFiles` is what destroys a version, so the server's key doesn't get it. Keys restricted to one bucket need `listAllBucketNames` to use B2's S3 API.

**Creating it.** Do this on your own computer, never on the server:
1. In the B2 web console, create the bucket with *Files in bucket: Private*, *Default encryption: Enable* and *Object Lock: Disable*.
2. Open its *Lifecycle Settings* and choose *Keep prior versions for this number of days: 7*. Don't choose *Keep only the last version of the file*, which destroys hidden files after one day. Don't keep the default either: it never destroys them, which breaks the 30-day erasure bound.
3. Create both keys with the [b2 CLI](https://www.backblaze.com/docs/cloud-storage-command-line-tools). The console only offers preset access types, and its *Read and Write* includes `deleteFiles`:

   ```bash
   b2 account authorize          # your account's master key; it never goes on the server
   b2 key create --bucket <bucket> marketplace-server  listBuckets,listAllBucketNames,listFiles,readFiles,writeFiles
   b2 key create --bucket <bucket> marketplace-monitor listBuckets,listAllBucketNames,listFiles
   ```
4. In `.env.backup`, set `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` to the server key's ID and secret. Set `RESTIC_REPOSITORY` to `s3:https://<endpoint shown on the bucket>/<bucket>`.

With this key, someone who takes over the server can hide backup files but not destroy them. Every earlier version survives for 7 days after it is hidden. Snapshots are kept 21 days, and hidden files are destroyed 7 days later, so an erased account is gone from every backup within 30 days.

Before go-live, check once on a test bucket that `restic forget --prune` works with a key like the server's and leaves hide markers rather than errors.

## Restore

`restore.sh` replaces everything in the target database's `public` schema with the snapshot:

* It creates the `app_api` role first if it's missing, because a dump holds no roles and its grants need the role. The role has no password; set one afterwards.
* The dump streams from restic into one transaction, so personal data never lands on disk. If anything fails, the transaction rolls back and the database stays exactly as it was.
* The same transaction carries the replaced database's `erasures` rows into the restored one. An account erased after the snapshot is listed only there, while the snapshot still holds its personal data.
* A bucket key that can only read is enough.

```bash
docker compose stop api                                  # once the API exists
docker compose run --rm backup restic snapshots          # the newest, or the pre-deploy one after a bad migration
docker compose run --rm backup restore.sh <snapshot-id | latest> --yes
# Once the API exists, before starting it again:
docker compose run --rm nightly node dist/jobs/reapply-erasures.js   # erase those accounts again
docker compose run --rm api node dist/jobs/reindex.js                # rebuild search (api is stopped, so run, not exec)
docker compose start api
```

`reapply-erasures` runs in the `nightly` service as `app_owner`, because the API's own role can't read `erasures`.

If the database being replaced is lost too (a dead disk), its `erasures` rows go with it, and accounts erased after the newest snapshot would come back. The `erasure` backups keep that to about the last 15 minutes.

**Restore drill, each semester.** Do it on a machine other than the server (a laptop with Docker), using only the break-glass record, never files from the server:
1. Create a read-only bucket key that expires within a day.
2. Check with `restic snapshots --no-lock` that the newest `nightly` snapshot is less than 26 hours old. (Without `--no-lock`, restic tries to write a lock file, which a read-only key can't.)
3. Restore it into a throwaway `postgres:17` container. Point `RESTORE_TARGET_URL` at that container and run `restore.sh latest --yes`.
4. Check that `users`, `items` and `access_logs` have rows, and that the newest `access_logs.created_at` is within a day of the snapshot.
5. Delete the container, its volume and the temporary key, because they hold personal data.
6. Record the date, the snapshot's age, how long the restore took and any problems in the admin register.

## Database access (DBeaver)

Postgres has no port of its own. `bin/db-access.sh` opens one for a while, bound to the server's `127.0.0.1` only, and you reach it through SSH:

```
DBeaver ──SSH──▶ server: 127.0.0.1:15432 ──▶ forwarder ──▶ postgres:5432
```

The forwarder is `socat` in the official Alpine image, on a network of its own plus `backend`. Nothing else is on its network, so `cloudflared` and Garage can't reach the database through it.

**Once: a read-only role for yourself.** `pg_read_all_data` is a built-in role that can read every table and change none. Role memberships aren't part of a database dump, so backups and restores don't depend on it.

```bash
docker compose exec postgres psql -U app_owner -d marketplace -c "CREATE ROLE dbeaver_ro LOGIN"
docker compose exec postgres psql -U app_owner -d marketplace -c "GRANT pg_read_all_data TO dbeaver_ro"
docker compose exec postgres psql -U app_owner -d marketplace -c "\password dbeaver_ro"   # asks for it
```

**Each time:**

```bash
bash bin/db-access.sh start        # open for 2 hours; "start 4" for 4
bash bin/db-access.sh status
bash bin/db-access.sh stop         # close it as soon as you're done
```

It closes by itself when the time is up. `DB_ACCESS_PORT` picks another port than 15432.

**In DBeaver:** a new PostgreSQL connection.

If your SSH hostname (`ssh.<domain>`) goes through a Cloudflare Tunnel behind Cloudflare Access, DBeaver can't reach it directly: your `~/.ssh/config` reaches it through `cloudflared access ssh`, and DBeaver's SSH client can't run that step itself. On your computer, start a local tunnel first (this works the same in PowerShell and bash) and leave that window open while you use DBeaver:

```bash
cloudflared access tcp --hostname ssh.<domain> --url localhost:2222
```

Then configure the connection in DBeaver:

| Tab | Setting |
| :--- | :--- |
| SSH | *Use SSH tunnel*: Host/IP `localhost`, Port `2222`, User Name `<username>` (your server login; a public key is best). On the same LAN or Tailscale without Cloudflare Access, use the server's address and port `22` instead |
| Main | Host `127.0.0.1`, port `15432` (resolved on the server, through the tunnel), database `marketplace`, user `dbeaver_ro` |
| Connection settings > General | Tick *Read-only connection* |

No SSL is needed inside SSH. Never open port 22 on the router; away from home, reach SSH through Cloudflare Access (above) or something like Tailscale.

**It's real personal data.** `users`, `access_logs` and `erasures` hold emails, names and IP addresses: don't export them or paste them anywhere. Use `app_owner` only for the runbook tasks that need it, such as an official data request, and record those in the admin register.

## User roles (admin)

A user is `USER` or `ADMIN` (`users.role`). There's no page for it: an admin is made in the database, as `app_owner`. The person must have signed in once, so their row exists.

**Make someone an admin** (run in `infra/` on the server; put their sign-in email in place of the example):

```bash
docker compose exec postgres psql -U app_owner -d marketplace -c \
  "UPDATE users SET role = 'ADMIN' WHERE email = 'someone@student.chula.ac.th' AND status = 'ACTIVE' RETURNING id, public_name, role"
```

**Back to a normal user:**

```bash
docker compose exec postgres psql -U app_owner -d marketplace -c \
  "UPDATE users SET role = 'USER' WHERE email = 'someone@student.chula.ac.th' RETURNING id, public_name, role"
```

**List the admins:**

```bash
docker compose exec postgres psql -U app_owner -d marketplace -c \
  "SELECT id, public_name, status, created_at FROM users WHERE role = 'ADMIN'"
```

- **When it applies:** the API reads the role with the session on every request, so the change applies on the user's next page load; no sign-out is needed. The admin pages are at `/admin`, desktop only.
- **Check the result:** `RETURNING` prints the changed row. `UPDATE 0` means no active user has that email: check the spelling, or ask them to sign in first.
- **Keep a record:** a role change made here isn't in `access_logs`, because it doesn't go through the API. Record who was made an admin or removed, when and by whom in the admin register.
- **Local development:** from the repository root, `pnpm db:psql` opens `psql` as `app_owner` on the dev stack; run the same `UPDATE` there. This works the same in PowerShell and bash.

## Listing limits

Three limits are settings in `.env.api`, so they change without a new release:

| Setting | Default | Allowed |
|---|---|---|
| `MAX_ACTIVE_LISTINGS` | 5 | 1–50 live listings per seller |
| `IMAGES_PER_LISTING_MIN` | 1 | 1–10 photos, and not more than the maximum |
| `IMAGES_PER_LISTING_MAX` | 3 | 1–10 photos |

A `.env.api` made before the photo settings existed has no lines for them, and the defaults apply: add the lines to change them. Then, in `infra/` on the server:

```bash
nano .env.api
docker compose up -d api        # recreates the container; `restart` would keep the old values
docker compose exec api printenv MAX_ACTIVE_LISTINGS IMAGES_PER_LISTING_MIN IMAGES_PER_LISTING_MAX
```

The API won't start with a value outside the range, and `docker compose logs api` names the setting. The API applies the change at once; the website shows the new numbers within 5 minutes, because it caches them.

**Lowering a limit doesn't touch existing listings.** Sellers over the new number of listings can't publish or renew until they're under it, but can still edit and end. A listing with more photos than the new maximum keeps them: its seller can reorder or remove photos, but not add more. Each upload request may hold at most one listing's worth of photos, and a user may have twice that uploaded and not yet published over 24 hours.

Every other limit (listing days, text lengths, rate limits) is in `packages/shared/src/limits.ts` and needs a release.

## Stored photos (Garage)

Garage has no web interface, and its own command shows bucket totals but can't list files. From `infra/`:

**Totals per bucket:**

```bash
docker compose exec garage /garage bucket list
docker compose exec garage /garage bucket info images      # object count and total size
```

**List the files.** This runs the AWS CLI in a throwaway container on the internal network, with the API's Garage key from `.env.api`, never printed:

```bash
docker run --rm --network marketplace_backend -e AWS_DEFAULT_REGION=garage \
  --env-file <(grep -E '^S3_(ACCESS_KEY_ID|SECRET_ACCESS_KEY)=' .env.api | sed 's/^S3_/AWS_/') \
  amazon/aws-cli:2.43.6 --endpoint-url http://garage:3900 s3 ls s3://images --recursive --human-readable
```

Keys look like `items/<itemId>/<imageId>-full.webp` (and `-thumb.webp`) and `avatars/<avatarId>.webp`. Use `s3://uploads` instead for raw uploads waiting to be processed.

**Look at one photo.** Once the tunnel has the `img.` route, open `https://img.<domain>/items/<itemId>/<imageId>-full.webp` in a browser: exactly what visitors get, through Cloudflare's cache. Before that, fetch it on the server the way the tunnel does, copy it to your laptop, then delete it from the server:

```bash
docker run --rm --network marketplace_edge --entrypoint curl amazon/aws-cli:2.43.6 \
  -sf -H "Host: img.<domain>" http://garage:3902/items/<itemId>/<imageId>-full.webp > ~/photo.webp
```

```powershell
scp <server>:photo.webp .
```

```bash
rm ~/photo.webp
```

* The buckets stay empty until the API runs on the server: only the API writes photos.
* **`uploads` holds personal data:** the photos exactly as students sent them, often with their GPS location in the metadata. The API strips it when it re-encodes them into `images`, and uploads expire after a day (a rule the API sets). Don't copy them off the server.

## Schedule and alerts

`cron/marketplace` is the crontab. Install it from `infra/`, as the user that runs `docker compose` (it must be in the `docker` group):

```bash
bash bin/install-cron.sh --print     # see what it will install
bash bin/install-cron.sh             # install /etc/cron.d/marketplace (asks for sudo)
```

It fills in this checkout's path and your user, so the checkout can live anywhere. Run it again after pulling a change to `cron/marketplace`. The times are the server's local time, so set the server's time zone first: `sudo timedatectl set-timezone Asia/Bangkok`.

| When | Job | Lock |
| :--- | :--- | :--- |
| `:05` every hour | `hourly`: expiry reminders and grace-window purge claims (`dist/jobs/hourly.js`) | `/tmp/mp-hourly.lock` |
| 03:30 | `nightly`: 13-step maintenance job as `app_owner` (`dist/jobs/nightly.js`) | `/tmp/mp-nightly.lock` |
| 04:00 | `backup`: the nightly backup, prune and check | `/tmp/mp-backup.lock` |
| Every 15 minutes (`:10, :25, :40, :55`) | `erasure-backup`: a backup only if an account was erased since the newest snapshot | `/tmp/mp-backup.lock` |

`erasure-backup` runs off the hour with `flock -n` so it skips while the nightly backup holds the lock; the nightly backup uses `flock -w 600` so it waits for an in-flight `:55` erasure run instead of skipping the night's backup.

**Alerts.** Each job runs under `bin/alert-on-fail`:
* It writes the job's output to `logs/<job>.log`, for the latest run, and a failed run's also to `logs/<job>.failed.log`. `logs/` is readable only by you, because output can hold personal data.
* If the job fails, it posts the job's name, exit status and time to the Discord webhook in `.env.alerts`, **never the output**: Discord is a third party.

To make the webhook: in Discord, open a private channel's *Edit Channel > Integrations > Webhooks > New Webhook*, then *Copy Webhook URL*. Test it with `bash bin/notify "test from the server"`. (LINE Notify closed in March 2025, and LINE's replacement needs a bot, not a webhook URL.)

## Tunnel

`cloudflared` is the only way in from the internet. Its routes are set in the Cloudflare dashboard, not in this repository:

| Public hostname | Service | Protection |
| :--- | :--- | :--- |
| `api.<domain>` | `http://api:8080` | A Cloudflare Access application that accepts only the web app's service token. Once the API exists |
| `upload.<domain>` | `http://garage:3900` | Cache bypass. WAF: only `POST` and `OPTIONS` to `/uploads` or `/uploads/`; at most 20 requests per 10 seconds per IP |
| `img.<domain>` | `http://garage:3902` | Cached 30 days at the edge, 1 hour in browsers. WAF: only `GET` and `HEAD` under `/items/` and `/avatars/` |

The tunnel keeps each request's own `Host` header, which is how Garage finds the `images` bucket for `img.<domain>`. `cloudflared` is on the `edge` network only, so it can reach Garage (and later the API), never Postgres or Meilisearch.

To turn it on:
1. In Cloudflare *Zero Trust > Networks > Tunnels*, create a tunnel of type *Cloudflared*, and copy the token from its install command (the long string after `--token`).
2. Put it in `.env.cloudflared` as `TUNNEL_TOKEN=...`.
3. Add the public hostnames above to the tunnel, after the Cloudflare settings below are in place, so no hostname is ever live without its protection.
4. Enable it, then start it:

```bash
echo COMPOSE_PROFILES=tunnel >> .env
docker compose up -d --wait
docker compose logs cloudflared       # "Registered tunnel connection" four times
```

It sits in the `tunnel` profile so that it starts only once its token exists. With a placeholder token it would restart forever and make `docker compose up --wait` fail.

## Cloudflare settings

All of these are set in the Cloudflare dashboard for your domain; nothing in this repository applies them. They work on the free plan. Replace `<domain>` with your domain.

### Access

**`api.<domain>`: only the web app may call the API.** Create this before the tunnel route for `api.`.
1. *Zero Trust > Access controls > Service credentials > Service Tokens > Create Service Token*. Copy the **Client ID** (it ends in `.access`) and the **Client Secret** at once: the secret is shown only once. If it's lost, use the token's **⋯ > Rotate secret**.
2. *Access controls > Applications > Add an application > Self-hosted*, domain `api.<domain>`. Give it one policy: action **Service Auth**, including that service token. Add nothing else, so everyone else is refused.
3. In Vercel, set `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`. The web app sends them as headers on every API call, and the API checks `X-Internal-Token` as well.

To rotate the token: create a second one, add it to the same policy, switch Vercel to it, then delete the old one.

**SSH, if it goes through a tunnel:** give its hostname (`ssh.<domain>`) an Access application that allows only the maintainers' email addresses (see [Database access (DBeaver)](#database-access-dbeaver) for connecting DBeaver through it).

### Cache rules

*Caching > Cache Rules > Create rule*, matching **Hostname equals**:

| Rule | Hostname | Settings |
| :--- | :--- | :--- |
| `images` | `img.<domain>` | **Eligible for cache**. *Edge TTL*: "Ignore cache-control header and use this TTL", **1 month**, plus a status code TTL of **400–599: no store**. *Browser TTL*: "Override origin", **1 hour** |
| `uploads` | `upload.<domain>` | **Bypass cache** |

The month at the edge is safe because the API purges a photo's URL from Cloudflare the moment it's deleted. Browsers can't be purged, so they keep a photo for an hour at most. Error responses aren't cached, so a URL requested before its photo exists can't stay "not found".

### WAF custom rules

*Security > Security rules > Create rule > **Custom rules*** (not *Rate limiting rules*, which can't match on the hostname). Two rules, **in this order**:

**1. Allowed requests: action Skip**, with only *All remaining custom rules* ticked. Leave rate limiting unticked, so uploads still count towards the rate limit:

```
(http.host eq "img.<domain>" and (http.request.method eq "GET" or http.request.method eq "HEAD") and (http.request.uri.path wildcard r"/items/*" or http.request.uri.path wildcard r"/avatars/*"))
or (http.host eq "upload.<domain>" and (http.request.method eq "POST" or http.request.method eq "OPTIONS") and (http.request.uri.path eq "/uploads" or http.request.uri.path eq "/uploads/"))
```

**2. Everything else on those two hostnames: action Block:**

```
(http.host eq "img.<domain>") or (http.host eq "upload.<domain>")
```

So `img.` only serves photos and avatars, and `upload.` only takes the browser's upload form and its CORS preflight.
* Paste the expressions through **Edit expression**.
* If Cloudflare offers to switch to the expression builder and says the expression "is not supported by the expression builder and will be discarded", click **Cancel**. The expression is fine; the visual builder just can't draw nested brackets.
* A *Skip* rule followed by a *Block* rule keeps each expression simple, with no `not`.

### Rate limiting rule

*Security > Security rules > Create rule > Rate limiting rules*. The free plan allows one rule, matching on the path only, counted per IP over 10 seconds:
- Expression: `(http.request.uri.path eq "/uploads" or http.request.uri.path eq "/uploads/")`. Only `upload.<domain>` uses those paths, because the API's paths start with `/v1/`.
- **20 requests per 10 seconds**, then **Block** for 10 seconds.

The browser's CORS preflight counts too, so that's about 10 photos per 10 seconds from one IP. A listing has at most 3 photos, and the API itself allows each user 20 uploads an hour, so this is only a backstop. It's kept loose because many students share a dorm's public IP.

### Cache purge token

The API removes deleted photos from Cloudflare's cache with this token.
1. *My Profile > API Tokens > Create Token > Start from scratch*.
2. One permission: **Zone > Cache Purge > Purge**, for one zone only, yours.
3. Copy the token at once.
4. Put it in `.env.api` as `CF_API_TOKEN`, with `CF_ZONE_ID` (on the domain's *Overview* page, in the *API* box).

If it leaks, all anyone can do is empty your cache. Test it on the server; this prints only whether it worked:

```bash
( set -a; . ./.env.api; curl -s -X POST "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/purge_cache" \
  -H "Authorization: Bearer $CF_API_TOKEN" -H "Content-Type: application/json" \
  --data '{"files":["https://img.<domain>/items/purge-test.webp"]}' | grep -o '"success":[a-z]*' )
```

### Checking it from outside

Single requests, from any computer:

```bash
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://img.<domain>/items/x.webp    # 403: blocked by Cloudflare
curl -s -o /dev/null -w '%{http_code}\n' https://img.<domain>/                        # 403: blocked by Cloudflare
curl -s https://upload.<domain>/uploads | head -c 150; echo                           # Cloudflare's block page
curl -s -o /dev/null -w '%{http_code}\n' https://img.<domain>/items/missing.webp      # 404 from Garage: the route works
curl -sI https://img.<domain>/items/missing.webp | grep -i cf-cache-status            # run twice: never HIT
curl -s https://api.<domain>/v1/health | grep -o '<title>[^<]*'                       # "Error ・ Cloudflare Access"
```

Look at the body when a request to `upload.` returns 403. Cloudflare's block page means the WAF stopped it. Garage's XML (`<Error><Code>AccessDenied`) means the request got past Cloudflare: the custom rules aren't active. Until the API has started once, `upload.`'s CORS preflight also gets Garage's "CORS request is not allowed", because the API sets that rule itself when it starts.

## Email (Resend)

The API sends five emails: a welcome email once, when a Google sign-in creates an account (always to the Google address); a 6-digit verification code email when a user sets or changes their notification email address; and three about a seller's listing: when it expires (it can still be renewed during the 3-day grace window), when reports hide it for review, and when an admin removes it (a report decision or a legal takedown; not the listings removed by banning their seller). The three listing emails go to the user's confirmed notification email when one is set, otherwise to their Google address. Until this section is done, `EMAIL_PROVIDER=console` only logs that an email would go out. The emails go through [Resend](https://resend.com), from a subdomain of yours.

1. Make a Resend account.
2. *Domains > Add Domain*: add a subdomain used only for this, such as `mail.horislab.com`, not the bare domain. Its reputation then stays separate from any other mail the domain sends.
3. Resend lists the DNS records to add (DKIM, and SPF for its bounce address). Add each one in Cloudflare (*DNS > Records*) exactly as shown, with the proxy **off** (grey cloud, *DNS only*). Then *Verify* in Resend; it can take a few minutes.
4. Add a DMARC record in Cloudflare: type `TXT`, name `_dmarc.mail` (for `mail.horislab.com`), content `v=DMARC1; p=none;`. `p=none` only reports; once a few weeks of mail have passed, you can tighten it to `p=quarantine`. If the bare domain already has a DMARC record, this subdomain's record takes precedence for this mail.
5. *API Keys > Create API Key*: permission **Sending access**, restricted to that one domain. Copy it at once; Resend shows it only once. Full access would let a leaked key read and delete your account's data; sending access to one domain lets it only send from there.
6. In `.env.api`:

   ```bash
   EMAIL_PROVIDER=resend
   EMAIL_API_KEY=re_...
   EMAIL_FROM="ตลาดหอ <no-reply@mail.horislab.com>"
   ```

   Keep the double quotes around `EMAIL_FROM`. The address must be on the verified domain. Nothing reads replies, and the emails say so.

   `init-secrets.sh` also writes `EMAIL_UNSUBSCRIBE_SECRET`, which signs both the one-click unsubscribe links and email verification codes. A `.env.api` made before it existed has no such line: add one, `echo "EMAIL_UNSUBSCRIBE_SECRET=$(openssl rand -hex 32)" >> .env.api`. The API won't start with `EMAIL_PROVIDER=resend` without it. Don't change it afterwards: that breaks the links in every email already sent and cancels any pending verification codes.
7. Restart the API: `docker compose up -d api`. If a setting is missing or `EMAIL_FROM` isn't `Name <address>` or a bare address, it stops at once and `docker compose logs api` names the setting.

**Unsubscribe links.** Sellers choose in *บัญชี › การแจ้งเตือน* whether they get expiry reminders and moderation notices (hidden for review, removed by an admin); both start on, and the API checks the choice when it sends. The welcome and verification-code emails are sent regardless and have no unsubscribe link. Every expiry and moderation email has a "stop these emails" link in its footer, to a confirmation page on the web app (`/email/unsubscribe`), and a `List-Unsubscribe` header with `List-Unsubscribe-Post` (RFC 8058), so Gmail and others show their own one-click *Unsubscribe* button, which posts to `/api/email/unsubscribe` on the web app. Both carry the user's ID, the category and an HMAC of the two made with `EMAIL_UNSUBSCRIBE_SECRET`; the web app passes them to the API's `POST /v1/email/unsubscribe`, which turns that one category off. A link never expires and can do nothing else, so it needs no sign-in. A skipped email is logged as `Email skipped` with `reason: "opted_out"`.

Test the key and the domain from the server. This sends one email to Resend's test address, which only simulates delivery, and prints only Resend's answer (an `id`, or an error name):

```bash
( set -a; . ./.env.api; curl -s https://api.resend.com/emails \
  -H "Authorization: Bearer $EMAIL_API_KEY" -H "Content-Type: application/json" \
  --data "{\"from\":\"$EMAIL_FROM\",\"to\":[\"delivered@resend.dev\"],\"subject\":\"test\",\"text\":\"test\"}"; echo )
```

To see the real emails, sign in once with a Google account that has never used the site (the welcome email), wait for one of your own listings to expire (or ask a friend to), or check *Emails* in Resend's dashboard after the next hourly job. The API logs each email it sends as `Email sent (resend)` with the listing's ID (the account's ID for `WELCOME` and `ADDRESS_CODE`), never the address: `docker compose logs api | grep -E 'Email (sent|rejected)|Outbox handler failed'`. With `EMAIL_PROVIDER=console` and `NODE_ENV=development`, `ADDRESS_CODE` also logs the 6-digit code for local testing.

**What happens when sending fails.** Each email is a row in the `outbox` table, sent by the API with the row's ID as Resend's idempotency key, so a retry after a lost answer is not sent twice (Resend keeps keys for 24 hours).
* Resend refuses the email itself, such as an invalid address (HTTP 400 or 422): the API logs `Email rejected permanently` with the HTTP status and Resend's error name, and does not try again. For `EMAIL_ADDRESS_CODE`, this also marks the pending verification's `send_failed_at` so the Notifications page tells the user the address couldn't be reached, and it doesn't count against the user's daily code limit.
* Rate limits and quotas (429), Resend outages (5xx), timeouts, and a wrong key or unverified domain (401, 403): the API tries again, waiting twice as long each time, up to 6 hours between tries. A row still failing after 10 tries shows in the nightly job's Discord alert as `stuckOutbox`. Fix the key or domain and the waiting emails go out on their next try.

**Known limit: dead addresses.** Email providers often accept valid-looking addresses up front and report a bounce only later. Because there is no Resend bounce webhook, a verification code sent to a mistyped address that looks valid shows no error (the user sees the spam hint and can try another address), and a confirmed address that later stops working keeps receiving listing emails without automatically switching back to the Google address.

Resend's free plan (checked 17 Dec 2026): 100 emails a day, 3,000 a month, 10 requests a second, and test emails count too. Past the daily quota, emails wait and go out after it resets (midnight UTC).

## Off-server freshness check

`.github/workflows/backup-freshness.yml` runs `bin/backup-freshness.sh` every day at 07:00 Bangkok time, on GitHub's machines, not the server. It lists `snapshots/` in the backup bucket with the monitor key, which can only list. It alerts, and the workflow run fails, if the newest snapshot is more than 26 hours old, if there are none, or if the bucket can't be listed. Because it runs elsewhere, it still alerts when the server is down, its cron has stopped, or someone on it has turned the alerts off. It needs no restic password: snapshot files are encrypted, but their upload times are visible.

To turn it on, in the GitHub repository's *Settings > Secrets and variables > Actions*:

| Kind | Name | Value |
| :--- | :--- | :--- |
| Secret | `BACKUP_S3_ENDPOINT` | `https://s3.<region>.backblazeb2.com` |
| Secret | `BACKUP_BUCKET` | The bucket's name |
| Secret | `BACKUP_MONITOR_KEY_ID`, `BACKUP_MONITOR_KEY` | The `marketplace-monitor` key |
| Secret | `ADMIN_ALERT_WEBHOOK_URL` | The same Discord webhook |
| Variable | `BACKUP_CHECK` | `on` |

Then run it once by hand from the *Actions* tab. Everything is a secret so that GitHub masks it in this public repository's logs, and the check prints nothing about the bucket.

GitHub turns off scheduled workflows in a public repository after 60 days without repository activity. If that happens, re-enable the workflow from the *Actions* tab.

## Tests

```bash
pnpm -F @chula-marketplace/infra test
```

| File | What it checks |
| :--- | :--- |
| `backup.test.ts` | Backup and restore against real Postgres 17 containers. A restore reproduces the schema, grants, sequences and every row; it can be done with read-only access; a failed restore changes nothing. Also retention, and that a failed `pg_dump` never becomes a snapshot |
| `init-secrets.test.ts` | File modes, value formats, and that nothing is overwritten |
| `versions.test.ts` | Production runs the versions the tests run: the Postgres, Garage and Meilisearch tags match the tests and the development stack, `migrate`'s dbmate matches `pnpm-lock.yaml`, `apps/api/Dockerfile` matches `.nvmrc` and `packageManager`, CI image names match compose, and `setup-stores.sh` matches the packages' setup code |
| `monitoring.test.ts` | `notify`, `alert-on-fail`, `install-cron.sh` and `backup-freshness.sh`, run in the AWS CLI image with Garage standing in for B2 and a small server standing in for Discord. A failed job's alert never carries its output |
| `compose.test.ts` | Runs `tests/compose-check.sh` from a `docker:cli` container against the real `docker-compose.yml`. It brings the stores up healthy and checks that nothing publishes a port, `backend` has no internet, and Garage refuses a readable secret. It checks that `cloudflared` stays off without its profile and runs on `edge` only, and that `edge` reaches Garage but not Postgres or Meilisearch. It runs `setup-stores.sh` twice, applies migrations, tests `db-access.sh`, runs nightly/pre-deploy/erasure backups, builds `apps/api/Dockerfile`, deploys `api` through `bin/deploy.sh`, verifies `api` has no published ports, answers `401`/`200` on `/v1/health` over `edge`, and encodes WebP with `sharp`, then tests restore through restic's S3 backend |

`compose-check.sh` works in `/tmp/mkt-infratest` on the Docker host. It uses its own project name, `marketplace-infratest`, and removes everything when it's done. The first run downloads `docker:29-cli` and needs internet access.
