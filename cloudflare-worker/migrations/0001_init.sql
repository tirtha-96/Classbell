-- ClassBell Cloudflare Worker D1 schema (zero PII, aggregate counters & SHA-256 result cache only)

CREATE TABLE IF NOT EXISTS kv_cache (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  expires_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_kv_cache_expires_at ON kv_cache(expires_at);

CREATE TABLE IF NOT EXISTS daily_stats (
  date TEXT NOT NULL,
  metric TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (date, metric)
);
