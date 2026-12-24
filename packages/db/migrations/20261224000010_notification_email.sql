-- Optional per-user notification email address and its pending 6-digit verification.
-- Listing emails go to notification_emails.email when present, otherwise users.email.
-- Verification codes are never stored; they are derived from notification_email_verifications.id.
-- Erasure clears both tables via trigger, whichever path marks the user DELETED.
-- The API running before this migration ignores the new tables and topic, so it keeps working.

-- migrate:up

CREATE TABLE notification_emails (                       -- a confirmed address; no row: use users.email
  user_id      UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email        TEXT NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
  verified_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notification_email_verifications (          -- at most one pending change per user
  id             UUID PRIMARY KEY,                       -- the code is derived from it, never stored
  user_id        UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  email          TEXT NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
  attempts       SMALLINT NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at     TIMESTAMPTZ NOT NULL,
  send_failed_at TIMESTAMPTZ                             -- the provider refused the address; no code went out
);

CREATE FUNCTION clear_notification_email_on_erasure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM notification_emails WHERE user_id = NEW.id;
  DELETE FROM notification_email_verifications WHERE user_id = NEW.id;
  RETURN NEW;
END $$;

CREATE TRIGGER users_erasure_clears_notification_email
  AFTER UPDATE OF status ON users
  FOR EACH ROW WHEN (NEW.status = 'DELETED' AND OLD.status IS DISTINCT FROM 'DELETED')
  EXECUTE FUNCTION clear_notification_email_on_erasure();

GRANT SELECT, INSERT, UPDATE, DELETE ON notification_emails, notification_email_verifications TO app_api;

ALTER TABLE outbox
  DROP CONSTRAINT outbox_topic_check,
  ADD CONSTRAINT outbox_topic_check CHECK (topic IN
    ('SEARCH_SYNC', 'EMAIL_EXPIRY_REMINDER', 'EMAIL_LISTING_HIDDEN', 'EMAIL_LISTING_REMOVED',
     'EMAIL_WELCOME', 'EMAIL_ADDRESS_CODE', 'ADMIN_ALERT'));

-- migrate:down

-- Drop queued EMAIL_ADDRESS_CODE rows first so the older CHECK constraint validates.
DELETE FROM outbox WHERE topic = 'EMAIL_ADDRESS_CODE';

ALTER TABLE outbox
  DROP CONSTRAINT outbox_topic_check,
  ADD CONSTRAINT outbox_topic_check CHECK (topic IN
    ('SEARCH_SYNC', 'EMAIL_EXPIRY_REMINDER', 'EMAIL_LISTING_HIDDEN', 'EMAIL_LISTING_REMOVED',
     'EMAIL_WELCOME', 'ADMIN_ALERT'));

DROP TRIGGER users_erasure_clears_notification_email ON users;
DROP FUNCTION clear_notification_email_on_erasure();
DROP TABLE notification_email_verifications;
DROP TABLE notification_emails;
