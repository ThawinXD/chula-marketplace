-- Roles and grants (LLD §3.3). app_owner (the container's superuser) owns every table and runs
-- migrations, the nightly job and restores. app_api gets only what the API needs:
--   * it can't UPDATE or DELETE access_logs (Computer Crime Act record),
--   * it can't read erasures,
--   * it can't hard-delete users or items.
-- The password is set out of band: ALTER ROLE app_api PASSWORD '...'.
-- Any later migration that adds a table or sequence the API uses must grant it in that migration.

-- migrate:up

CREATE ROLE app_api LOGIN;
GRANT USAGE ON SCHEMA public TO app_api;

GRANT SELECT, INSERT, UPDATE         ON users, items, item_images, user_avatars, reports, takedown_requests, announcements TO app_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON sessions, item_tags, outbox, item_daily_views TO app_api;
GRANT SELECT, INSERT                 ON tags, access_logs TO app_api;
GRANT SELECT, INSERT, UPDATE         ON user_consents TO app_api;    -- UPDATE only to null ip_address on erasure
GRANT SELECT                         ON categories, dorm_buildings, item_phases TO app_api;
GRANT INSERT                         ON analytics_events, erasures TO app_api;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO app_api;

-- Functions are executable by PUBLIC by default; partition maintenance is for the nightly job only.
REVOKE EXECUTE ON FUNCTION maintain_access_log_partitions() FROM PUBLIC;

-- migrate:down

GRANT EXECUTE ON FUNCTION maintain_access_log_partitions() TO PUBLIC;
DROP OWNED BY app_api;   -- revokes every grant above in this database
DROP ROLE app_api;
