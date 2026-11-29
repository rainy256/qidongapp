CREATE TABLE app_feedback (
  member_id TEXT NOT NULL REFERENCES app_members(id),
  id TEXT NOT NULL,
  member_nickname TEXT NOT NULL,
  installation_id TEXT NOT NULL,
  app_version TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('error', 'suggestion')),
  occurred_at INTEGER NOT NULL,
  received_at INTEGER NOT NULL,
  operation TEXT,
  reason TEXT,
  http_status INTEGER,
  upstream_status INTEGER,
  elapsed_ms INTEGER,
  message TEXT,
  PRIMARY KEY (member_id, id),
  CHECK ((kind = 'error' AND operation IS NOT NULL AND reason IS NOT NULL AND message IS NULL)
      OR (kind = 'suggestion' AND message IS NOT NULL AND operation IS NULL AND reason IS NULL))
);
CREATE INDEX app_feedback_recent ON app_feedback(kind, received_at DESC);
CREATE INDEX app_feedback_member_time ON app_feedback(member_id, received_at DESC);
