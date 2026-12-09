-- Log tables (LLD §3.2). access_logs is the Computer Crime Act record: range-partitioned by month
-- so retention can drop whole partitions. analytics_events is anonymous (never a user ID or IP)
-- and is deleted nightly, because 30-day retention is too fine for monthly partitions.

-- migrate:up

CREATE TABLE access_logs (
  id          BIGSERIAL,
  event_type  TEXT        NOT NULL,                     -- values in the shared events list
  actor_type  TEXT        NOT NULL CHECK (actor_type IN ('USER', 'ADMIN', 'SYSTEM')),
  actor_id    UUID,                                     -- NULL for SYSTEM
  target_id   UUID,
  ip_address  INET,
  user_agent  TEXT,
  metadata    JSONB       NOT NULL DEFAULT '{}',        -- request_id, reason codes, changed field names; never contact links or free text
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);
CREATE INDEX access_logs_type_time  ON access_logs (event_type, created_at);
CREATE INDEX access_logs_actor_time ON access_logs (actor_id, created_at);
CREATE INDEX access_logs_target     ON access_logs (target_id, created_at);

CREATE TABLE analytics_events (                         -- anonymous: never a user ID or IP
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_type  TEXT        NOT NULL,                     -- SEARCH_PERFORMED
  metadata    JSONB       NOT NULL DEFAULT '{}',        -- { q, filters, resultCount, source }
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX analytics_events_time ON analytics_events (created_at);

-- Creates this month's and the next two months' partitions, and drops partitions whose
-- upper bound is more than 90 days old, so every row is kept at least 90 days (HLD §5.2).
-- Runs in UTC whatever the caller's session time zone, so partition bounds are always
-- UTC month starts and never overlap or leave gaps.
CREATE FUNCTION maintain_access_log_partitions() RETURNS void
LANGUAGE plpgsql
SET timezone = 'UTC'
AS $$
DECLARE
  m      date;
  r      record;
  upper  timestamptz;
BEGIN
  FOR i IN 0..2 LOOP
    m := (date_trunc('month', now()) + make_interval(months => i))::date;
    EXECUTE format(
      'CREATE TABLE IF NOT EXISTS %I PARTITION OF access_logs FOR VALUES FROM (%L) TO (%L)',
      'access_logs_' || to_char(m, 'YYYYMM'), m, (m + interval '1 month')::date);
  END LOOP;

  FOR r IN
    SELECT c.relname, pg_get_expr(c.relpartbound, c.oid) AS bound
    FROM pg_inherits inh
    JOIN pg_class c ON c.oid = inh.inhrelid
    WHERE inh.inhparent = 'access_logs'::regclass
  LOOP
    upper := (regexp_match(r.bound, 'TO \(''([^'']+)''\)'))[1]::timestamptz;
    IF upper < now() - interval '90 days' THEN
      EXECUTE format('DROP TABLE %I', r.relname);
    END IF;
  END LOOP;
END $$;

SELECT maintain_access_log_partitions();

-- migrate:down

DROP FUNCTION maintain_access_log_partitions();
DROP TABLE analytics_events;
DROP TABLE access_logs;   -- drops every partition with it
