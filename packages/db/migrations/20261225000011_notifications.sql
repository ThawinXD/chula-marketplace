-- In-website notifications for a listing's seller (expiry, hidden for review, restored, removed).
-- There is intentionally no user_id column: the seller is resolved through items.seller_id.
-- A foreign key to users would lock the seller's users row after locking items, reversing the
-- site's lock order and risking deadlocks with publish or renew.
-- Only the listing reference, kind, and timestamps are stored; display copy is derived from the
-- listing's current state. Erasure clears a seller's notices via the trigger below, whichever path
-- marks the user DELETED.

-- migrate:up

CREATE TABLE notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id     UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN
                ('LISTING_EXPIRED', 'LISTING_HIDDEN', 'LISTING_RESTORED', 'LISTING_REMOVED')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at     TIMESTAMPTZ
);
CREATE INDEX notifications_item ON notifications (item_id);

CREATE FUNCTION clear_notifications_on_erasure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM notifications
  WHERE item_id IN (SELECT id FROM items WHERE seller_id = NEW.id);
  RETURN NEW;
END $$;

CREATE TRIGGER users_erasure_clears_notifications
  AFTER UPDATE OF status ON users
  FOR EACH ROW WHEN (NEW.status = 'DELETED' AND OLD.status IS DISTINCT FROM 'DELETED')
  EXECUTE FUNCTION clear_notifications_on_erasure();

-- DELETE is for the erasure trigger, which runs as the role that updates the user.
GRANT SELECT, INSERT, DELETE ON notifications TO app_api;
GRANT UPDATE (read_at) ON notifications TO app_api;

-- migrate:down

DROP TRIGGER users_erasure_clears_notifications ON users;
DROP FUNCTION clear_notifications_on_erasure();
DROP TABLE notifications;
