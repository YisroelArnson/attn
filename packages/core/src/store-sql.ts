import type { AgentRole, AttnAgent, AttnInvite, AttnItem, AttnKind, AttnStatus, ListItemsFilter } from "./types.js";

export const SQLITE_SCHEMA_SQL = `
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
  snoozed_until INTEGER,
  pinned_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attn_items_status_created
  ON attn_items (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attn_items_project
  ON attn_items (project, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attn_items_agent
  ON attn_items (agent_id, created_at DESC);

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
`;

export const POSTGRES_SCHEMA_SQL = `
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
  seen_at BIGINT,
  snoozed_until BIGINT,
  pinned_at BIGINT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

ALTER TABLE attn_items ADD COLUMN IF NOT EXISTS snoozed_until BIGINT;
ALTER TABLE attn_items ADD COLUMN IF NOT EXISTS pinned_at BIGINT;

CREATE INDEX IF NOT EXISTS idx_attn_items_status_created
  ON attn_items (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attn_items_project
  ON attn_items (project, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attn_items_agent
  ON attn_items (agent_id, created_at DESC);

CREATE TABLE IF NOT EXISTS attn_agents (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'write',
  project TEXT,
  token_hash TEXT NOT NULL UNIQUE,
  token_prefix TEXT NOT NULL,
  revoked_at BIGINT,
  last_used_at BIGINT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attn_agents_token_hash
  ON attn_agents (token_hash);

CREATE TABLE IF NOT EXISTS attn_invites (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'write',
  project TEXT,
  expires_at BIGINT NOT NULL,
  claimed_at BIGINT,
  agent_id TEXT,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attn_invites_code_hash
  ON attn_invites (code_hash);
`;

export interface AttnRow {
  id: string;
  text: string;
  context: string | null;
  kind: string;
  source: string | null;
  project: string | null;
  url: string | null;
  agent_id: string | null;
  status: string;
  reply: string | null;
  seen_at: number | string | null;
  snoozed_until?: number | string | null;
  pinned_at?: number | string | null;
  created_at: number | string;
  updated_at: number | string;
}

export interface AgentRow {
  id: string;
  name: string;
  role: string;
  project: string | null;
  token_hash: string;
  token_prefix: string;
  revoked_at: number | string | null;
  last_used_at: number | string | null;
  created_at: number | string;
  updated_at: number | string;
}

export interface InviteRow {
  id: string;
  code_hash: string;
  name: string;
  role: string;
  project: string | null;
  expires_at: number | string;
  claimed_at: number | string | null;
  agent_id: string | null;
  created_at: number | string;
}

function parseRole(raw: string): AgentRole {
  if (raw === "read_own" || raw === "read_all" || raw === "admin") return raw;
  return "write";
}

export function rowToItem(row: AttnRow): AttnItem {
  return {
    id: String(row.id),
    text: String(row.text),
    context: row.context === null || row.context === undefined ? null : String(row.context),
    kind: (row.kind === "question" ? "question" : "update") as AttnKind,
    source: row.source === null || row.source === undefined ? null : String(row.source),
    project: row.project === null || row.project === undefined ? null : String(row.project),
    url: row.url === null || row.url === undefined ? null : String(row.url),
    agentId: row.agent_id === null || row.agent_id === undefined ? null : String(row.agent_id),
    status: (row.status === "done" ? "done" : "open") as AttnStatus,
    reply: row.reply === null || row.reply === undefined ? null : String(row.reply),
    seenAt: row.seen_at === null || row.seen_at === undefined ? null : Number(row.seen_at),
    snoozedUntil:
      row.snoozed_until === null || row.snoozed_until === undefined ? null : Number(row.snoozed_until),
    pinnedAt: row.pinned_at === null || row.pinned_at === undefined ? null : Number(row.pinned_at),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

export function rowToAgent(row: AgentRow): AttnAgent {
  return {
    id: String(row.id),
    name: String(row.name),
    role: parseRole(String(row.role)),
    project: row.project === null || row.project === undefined ? null : String(row.project),
    tokenHash: String(row.token_hash),
    tokenPrefix: String(row.token_prefix),
    revokedAt: row.revoked_at === null || row.revoked_at === undefined ? null : Number(row.revoked_at),
    lastUsedAt: row.last_used_at === null || row.last_used_at === undefined ? null : Number(row.last_used_at),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

export function rowToInvite(row: InviteRow): AttnInvite {
  return {
    id: String(row.id),
    codeHash: String(row.code_hash),
    name: String(row.name),
    role: parseRole(String(row.role)),
    project: row.project === null || row.project === undefined ? null : String(row.project),
    expiresAt: Number(row.expires_at),
    claimedAt: row.claimed_at === null || row.claimed_at === undefined ? null : Number(row.claimed_at),
    agentId: row.agent_id === null || row.agent_id === undefined ? null : String(row.agent_id),
    createdAt: Number(row.created_at),
  };
}

export function buildListQuery(
  filter: ListItemsFilter = {},
  placeholder: (index: number) => string = () => "?"
): { sql: string; params: unknown[] } {
  const status = filter.status ?? "open";
  const limit = Math.min(Math.max(filter.limit ?? 100, 1), 200);
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (status !== "all") {
    params.push(status);
    clauses.push(`status = ${placeholder(params.length)}`);
  }
  if (filter.kind) {
    params.push(filter.kind);
    clauses.push(`kind = ${placeholder(params.length)}`);
  }
  if (filter.project) {
    params.push(filter.project);
    clauses.push(`project = ${placeholder(params.length)}`);
  }
  if (filter.agentId) {
    params.push(filter.agentId);
    clauses.push(`agent_id = ${placeholder(params.length)}`);
  }

  params.push(limit);
  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const sql = `SELECT id, text, context, kind, source, project, url, agent_id, status, reply, seen_at, snoozed_until, pinned_at, created_at, updated_at
    FROM attn_items
    ${where}
    ORDER BY created_at DESC, id DESC
    LIMIT ${placeholder(params.length)}`;

  return { sql, params };
}
