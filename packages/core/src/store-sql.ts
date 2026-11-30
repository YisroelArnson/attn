import type { AttnItem, AttnKind, AttnStatus, ListItemsFilter } from "./types.js";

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
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attn_items_status_created
  ON attn_items (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attn_items_project
  ON attn_items (project, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attn_items_agent
  ON attn_items (agent_id, created_at DESC);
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
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attn_items_status_created
  ON attn_items (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attn_items_project
  ON attn_items (project, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attn_items_agent
  ON attn_items (agent_id, created_at DESC);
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
  created_at: number | string;
  updated_at: number | string;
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
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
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
  const sql = `SELECT id, text, context, kind, source, project, url, agent_id, status, reply, seen_at, created_at, updated_at
    FROM attn_items
    ${where}
    ORDER BY created_at DESC, id DESC
    LIMIT ${placeholder(params.length)}`;

  return { sql, params };
}
