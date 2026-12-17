-- Two more seller emails go through the outbox: a welcome email when an account is created
-- (EMAIL_WELCOME, payload { userId }) and a notice when an admin removes a listing
-- (EMAIL_LISTING_REMOVED, payload { itemId }). Like the others, the payload holds IDs only.
-- The API running before this migration never queues either topic, so it keeps working.

-- migrate:up

ALTER TABLE outbox
  DROP CONSTRAINT outbox_topic_check,
  ADD CONSTRAINT outbox_topic_check CHECK (topic IN
    ('SEARCH_SYNC', 'EMAIL_EXPIRY_REMINDER', 'EMAIL_LISTING_HIDDEN', 'EMAIL_LISTING_REMOVED',
     'EMAIL_WELCOME', 'ADMIN_ALERT'));

-- migrate:down

-- The older constraint can't hold rows for the new topics, and the older API can't send them (it
-- would mark them done unsent), so they are dropped first.
DELETE FROM outbox WHERE topic IN ('EMAIL_LISTING_REMOVED', 'EMAIL_WELCOME');

ALTER TABLE outbox
  DROP CONSTRAINT outbox_topic_check,
  ADD CONSTRAINT outbox_topic_check CHECK (topic IN
    ('SEARCH_SYNC', 'EMAIL_EXPIRY_REMINDER', 'EMAIL_LISTING_HIDDEN', 'ADMIN_ALERT'));
