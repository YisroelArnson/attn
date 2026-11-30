CREATE TABLE IF NOT EXISTS attn_agents (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'write',
  project TEXT,
  token_hash TEXT NOT NULL UNIQUE,
  token_prefix TEXT NOT NULL,
  revoked_at INTEGER,
  last_used_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attn_agents_token_hash
  ON attn_agents (token_hash);

CREATE TABLE IF NOT EXISTS attn_invites (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'write',
  project TEXT,
  expires_at INTEGER NOT NULL,
  claimed_at INTEGER,
  agent_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attn_invites_code_hash
  ON attn_invites (code_hash);
