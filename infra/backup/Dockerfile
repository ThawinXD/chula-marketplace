# Backup and restore tools: pg_dump, pg_restore and psql from Postgres 17 (the server's version),
# and restic. Runs as a one-off container: docker compose run --rm backup [restore.sh ...]
FROM restic/restic:0.20.0 AS restic

FROM postgres:17
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY --from=restic /usr/bin/restic /usr/local/bin/restic
COPY --chmod=755 backup.sh restore.sh /usr/local/bin/
ENTRYPOINT []
CMD ["backup.sh"]
