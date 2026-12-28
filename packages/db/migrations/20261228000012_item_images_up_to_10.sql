-- Photos per listing became a server setting (IMAGES_PER_LISTING_MIN / IMAGES_PER_LISTING_MAX, at
-- most 10), so a photo's position may now go up to 10. The API still refuses more photos than the
-- setting allows; this is only the outer bound. Widening a CHECK is safe for the running API.

-- migrate:up

ALTER TABLE item_images DROP CONSTRAINT item_images_display_order_check;
ALTER TABLE item_images ADD CONSTRAINT item_images_display_order_check
  CHECK (display_order BETWEEN 1 AND 10);

-- migrate:down

-- Fails while any listing has a photo in position 4 or later; remove those photos first.
ALTER TABLE item_images DROP CONSTRAINT item_images_display_order_check;
ALTER TABLE item_images ADD CONSTRAINT item_images_display_order_check
  CHECK (display_order BETWEEN 1 AND 3);
