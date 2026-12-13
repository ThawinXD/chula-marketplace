-- Composite ordering index on partitioned access_logs so unfiltered admin audit
-- log queries (ORDER BY created_at DESC, id DESC) avoid scanning entire partitions.

-- migrate:up

CREATE INDEX access_logs_time_id ON access_logs (created_at DESC, id DESC);

-- migrate:down

DROP INDEX access_logs_time_id;
