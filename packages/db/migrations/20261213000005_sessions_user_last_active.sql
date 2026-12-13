-- Index for admin user activity lookup and per-user session history/export queries
-- that include revoked sessions, unlike the partial sessions_user_live index.

-- migrate:up

CREATE INDEX sessions_user_last_active ON sessions (user_id, last_active_at DESC);

-- migrate:down

DROP INDEX sessions_user_last_active;
