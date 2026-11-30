import type { AttnItem, ListItemsFilter, QueueStore, UpdateItemInput } from "./types.js";
import { type AttnRow, buildListQuery, rowToItem } from "./store-sql.js";

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  all<T = unknown>(): Promise<{ results?: T[] }>;
  first<T = unknown>(): Promise<T | null>;
  run(): Promise<{ meta?: { changes?: number } }>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
}

export class D1QueueStore implements QueueStore {
  constructor(private readonly db: D1DatabaseLike) {}

  async create(item: AttnItem): Promise<AttnItem> {
    await this.db
      .prepare(
        `INSERT INTO attn_items (
          id, text, context, kind, source, project, url, agent_id, status, reply, seen_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        item.id,
        item.text,
        item.context,
        item.kind,
        item.source,
        item.project,
        item.url,
        item.agentId,
        item.status,
        item.reply,
        item.seenAt,
        item.createdAt,
        item.updatedAt
      )
      .run();
    return item;
  }

  async get(id: string): Promise<AttnItem | null> {
    const row = await this.db
      .prepare(
        `SELECT id, text, context, kind, source, project, url, agent_id, status, reply, seen_at, created_at, updated_at
         FROM attn_items WHERE id = ?`
      )
      .bind(id)
      .first<AttnRow>();
    return row ? rowToItem(row) : null;
  }

  async list(filter: ListItemsFilter = {}): Promise<AttnItem[]> {
    const { sql, params } = buildListQuery(filter);
    const res = await this.db.prepare(sql).bind(...params).all<AttnRow>();
    return (res.results ?? []).map(rowToItem);
  }

  async update(id: string, patch: UpdateItemInput, updatedAt: number): Promise<AttnItem | null> {
    const sets: string[] = ["updated_at = ?"];
    const params: unknown[] = [updatedAt];

    if (patch.status !== undefined) {
      sets.push("status = ?");
      params.push(patch.status);
    }
    if (patch.seenAt !== undefined) {
      sets.push("seen_at = ?");
      params.push(patch.seenAt);
    }
    if (patch.reply !== undefined) {
      sets.push("reply = ?");
      params.push(patch.reply);
    }

    params.push(id);
    const res = await this.db
      .prepare(`UPDATE attn_items SET ${sets.join(", ")} WHERE id = ?`)
      .bind(...params)
      .run();

    if ((res.meta?.changes ?? 0) === 0) {
      return null;
    }
    return this.get(id);
  }

  async delete(id: string): Promise<boolean> {
    const res = await this.db.prepare(`DELETE FROM attn_items WHERE id = ?`).bind(id).run();
    return (res.meta?.changes ?? 0) > 0;
  }

  async markAllDone(updatedAt: number): Promise<number> {
    const res = await this.db
      .prepare(`UPDATE attn_items SET status = 'done', updated_at = ? WHERE status = 'open'`)
      .bind(updatedAt)
      .run();
    return res.meta?.changes ?? 0;
  }

  async getVersion(): Promise<string> {
    const row = await this.db
      .prepare(`SELECT COUNT(*) AS cnt, COALESCE(MAX(updated_at), 0) AS max_u FROM attn_items`)
      .first<{ cnt: number; max_u: number }>();
    return `d1-${row?.cnt ?? 0}-${row?.max_u ?? 0}`;
  }
}
