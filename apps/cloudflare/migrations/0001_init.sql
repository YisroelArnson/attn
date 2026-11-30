CREATE TABLE IF NOT EXISTS attn_items (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  context TEXT,
  kind TEXT NOT NULL DEFAULT 'update',
  source TEXT,
  project TEXT,
  url TEXT,
  agent_id TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  reply TEXT,
  seen_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attn_items_status_created
  ON attn_items (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attn_items_project
  ON attn_items (project, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attn_items_agent
  ON attn_items (agent_id, created_at DESC);
