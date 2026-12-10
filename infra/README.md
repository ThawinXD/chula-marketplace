# infra

The home server's production setup: one Docker Compose project, `marketplace`. The server keeps a checkout of this repository at `/srv/marketplace` and runs every command below from `/srv/marketplace/infra`. The server runs Linux, so these commands are for bash. The tests run on any system (see [Tests](#tests)).

| File | What it does |
| :--- | :--- |
| `docker-compose.yml` | PostgreSQL 17, Garage, Meilisearch and the `backup` job. No service publishes a port to the host. Services on the `backend` network alone have no internet access |
| `init-secrets.sh` | Creates the secret files below with random values and `chmod 600`. Never overwrites a file that exists |
| `backup/Dockerfile` | The backup image: `pg_dump`, `pg_restore` and `psql` from Postgres 17, and restic |
| `backup/backup.sh` | Dumps the database into the restic repository. Nightly runs also prune and check |
| `backup/restore.sh` | Replaces the database with a snapshot, all or nothing |
| `tests/` | Tests against real containers |

**Not here yet:** the API and its nightly job, cloudflared, the crontab, `deploy.sh` and staging. They come with the API.

## Secret files

All are created by `init-secrets.sh`, `chmod 600`, and ignored by git. Never commit or copy them off the server, except the restic password (below).

| File | Holds |
| :--- | :--- |
| `.env.postgres` | The `app_owner` password |
| `.env.meili` | The Meilisearch master key |
| `.env.backup` | `PG_OWNER_URL`, `RESTIC_REPOSITORY` and the backup bucket key (filled in by hand) |
| `secrets/garage_rpc_secret` | Garage's cluster secret. Garage refuses to start if the file is readable by anyone but its owner |
| `secrets/restic_password` | Encrypts every backup |

**The restic password can't be reissued.** Without it every backup is unreadable. Copy it into the break-glass record as soon as `init-secrets.sh` creates it: the maintainers' shared password-manager vault, and a sealed paper copy kept somewhere else. Both copies must change the same day the password changes.

## First start

```bash
cd /srv/marketplace/infra
bash init-secrets.sh
# Fill in RESTIC_REPOSITORY and the bucket key in .env.backup (see Backup bucket).
docker compose up -d --wait
docker compose --profile jobs build backup      # until CI publishes the backup image
docker compose run --rm backup restic init      # once: creates the encrypted repository
docker compose run --rm backup                  # a first backup
```

Then set up the database, Garage and Meilisearch with the setup scripts in `packages/db`, `packages/storage` and `packages/search`. They aren't wired to this compose project yet.

## Backups

`docker compose run --rm backup` takes a `nightly` snapshot, then:
* forgets snapshots older than 21 days and prunes their data completely (`--max-unused 0`);
* reads back 5% of the repository to check it.

`BACKUP_TAG=pre-deploy` takes a snapshot only, so a deploy stays quick.

`BACKUP_TAG=erasure` runs every 15 minutes. It backs up only if an account was erased since the newest snapshot, and it doesn't prune. If the server's disk died, a restore would only have the snapshots, and an erasure newer than all of them would be undone; this keeps that to the last 15 minutes or so. An erasure up to 5 minutes before the newest snapshot also counts, because it may have committed after that dump started.

All three kinds count towards the same 21 days.

* restic runs `pg_dump` itself and saves a snapshot only if the dump succeeds, so a half-finished dump never becomes the newest backup.
* Every snapshot has host `marketplace` and file `/marketplace.dump`. restic applies retention per host and path, so a new name per run would mean nothing is ever pruned.
* Photos in Garage and the Meilisearch index are not backed up. The index is rebuilt from Postgres.

```bash
docker compose run --rm backup restic snapshots          # list snapshots
docker compose run --rm -e BACKUP_TAG=pre-deploy backup  # a backup that doesn't prune
docker compose run --rm -e BACKUP_TAG=erasure backup     # what cron runs every 15 minutes
```

**Schedule.** Until the full crontab, with failure alerts, comes with the API, these two lines in `/etc/cron.d/marketplace` run the backups. Replace `deploy` with the user that runs compose, and the path if your checkout is elsewhere:

```cron
0    4 * * *  deploy  cd /srv/marketplace/infra && flock -n /tmp/mp-backup.lock docker compose run --rm backup
*/15 * * * *  deploy  cd /srv/marketplace/infra && flock -n /tmp/mp-backup.lock docker compose run --rm -e BACKUP_TAG=erasure backup
```

The server's time zone should be Asia/Bangkok, so 4 is 04:00 local. Until alerts exist, a failed run is only visible in the cron log, so check `restic snapshots` now and then.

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

## Tests

```bash
pnpm -F @chula-marketplace/infra test
```

| File | What it checks |
| :--- | :--- |
| `backup.test.ts` | Backup and restore against real Postgres 17 containers. A restore reproduces the schema, grants, sequences and every row; it can be done with read-only access; a failed restore changes nothing. Also retention, and that a failed `pg_dump` never becomes a snapshot |
| `init-secrets.test.ts` | File modes, value formats, and that nothing is overwritten |
| `compose.test.ts` | Runs `tests/compose-check.sh` from a `docker:cli` container against the real `docker-compose.yml`. It brings the stack up healthy and checks that nothing publishes a port, `backend` has no internet, and Garage refuses a readable secret. It then backs up and restores through restic's S3 backend, with Garage standing in for B2 |

`compose-check.sh` works in `/tmp/mkt-infratest` on the Docker host. It uses its own project name, `marketplace-infratest`, and removes everything when it's done. The first run downloads `docker:29-cli` and needs internet access.
