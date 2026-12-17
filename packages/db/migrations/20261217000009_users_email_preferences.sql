-- Which optional emails a user gets: the expiry reminder, and the notices that a listing was hidden
-- for review or removed by an admin. Both default to on, so existing users keep getting them. The
-- user changes them in their account settings or with the one-click unsubscribe link in each email.
-- They aren't personal data, so erasure leaves them as they are.
-- app_api already has UPDATE on the whole users table, so no grant is needed.
-- The API running before this migration never reads or writes them, so it keeps working.

-- migrate:up

ALTER TABLE users
  ADD COLUMN email_expiry_reminders   BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN email_moderation_notices BOOLEAN NOT NULL DEFAULT TRUE;

-- migrate:down

ALTER TABLE users
  DROP COLUMN email_expiry_reminders,
  DROP COLUMN email_moderation_notices;
