-- The seller's private sales history: one row per listing marked SOLD, holding only its title,
-- price and sold date. It outlives the item row (deleted 90 days after the listing ends) and stays
-- until the seller deletes the entry or the account. Erasure clears it through the trigger below,
-- whichever path sets the user DELETED (DELETE /me, or reapply-erasures after a restore).

-- migrate:up

CREATE TABLE sales_history (
  id          UUID PRIMARY KEY,                          -- the sold listing's id; no FK, the item row goes after 90 days
  seller_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL CHECK (char_length(title) BETWEEN 3 AND 80),
  price_thb   INTEGER NOT NULL CHECK (price_thb BETWEEN 0 AND 1000000),
  sold_at     TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX sales_history_seller ON sales_history (seller_id, sold_at DESC);

CREATE FUNCTION clear_sales_history_on_erasure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM sales_history WHERE seller_id = NEW.id;
  RETURN NEW;
END $$;

CREATE TRIGGER users_erasure_clears_sales_history
  AFTER UPDATE OF status ON users
  FOR EACH ROW WHEN (NEW.status = 'DELETED' AND OLD.status IS DISTINCT FROM 'DELETED')
  EXECUTE FUNCTION clear_sales_history_on_erasure();

-- No UPDATE: a record never changes. DELETE for the seller's own "remove from history".
GRANT SELECT, INSERT, DELETE ON sales_history TO app_api;

-- Sold listings still in the database become the start of each seller's history.
INSERT INTO sales_history (id, seller_id, title, price_thb, sold_at)
SELECT i.id, i.seller_id, i.title, i.price_thb, i.ended_at
FROM items i
JOIN users u ON u.id = i.seller_id
WHERE i.status = 'SOLD' AND i.ended_at IS NOT NULL AND u.status <> 'DELETED';

-- migrate:down

DROP TRIGGER users_erasure_clears_sales_history ON users;
DROP FUNCTION clear_sales_history_on_erasure();
DROP TABLE sales_history;
