import { DatabaseSync } from "node:sqlite";
import {
  type AttnItem,
  type AttnRow,
  type ListItemsFilter,
  type QueueStore,
  SQLITE_SCHEMA_SQL,
  type UpdateItemInput,
  buildListQuery,
  rowToItem,
} from "@attn/core";

export class NodeSqliteQueueStore implements QueueStore {
  private readonly db: DatabaseSync;

  constructor(filename = "attn.db") {
    this.db = new DatabaseSync(filename);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec(SQLITE_SCHEMA_SQL);
  }

  async create(item: AttnItem): Promise<AttnItem> {
    const stmt = this.db.prepare(
      `INSERT INTO attn_items (
        id, text, context, kind, source, project, url, agent_id, status, reply, seen_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    stmt.run(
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
    );
    return item;
  }

  async get(id: string): Promise<AttnItem | null> {
    const stmt = this.db.prepare(
      `SELECT id, text, context, kind, source, project, url, agent_id, status, reply, seen_at, created_at, updated_at
       FROM attn_items WHERE id = ?`
    );
    const row = stmt.get(id) as unknown as AttnRow | undefined;
    return row ? rowToItem(row) : null;
  }

  async list(filter: ListItemsFilter = {}): Promise<AttnItem[]> {
    const { sql, params } = buildListQuery(filter);
    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...(params as Array<string | number | null>)) as unknown as AttnRow[];
    return rows.map(rowToItem);
  }

  async update(id: string, patch: UpdateItemInput, updatedAt: number): Promise<AttnItem | null> {
    const sets: string[] = ["updated_at = ?"];
    const params: Array<string | number | null> = [updatedAt];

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
    const res = this.db.prepare(`UPDATE attn_items SET ${sets.join(", ")} WHERE id = ?`).run(...params);
    if (Number(res.changes) === 0) return null;
    return this.get(id);
  }

  async delete(id: string): Promise<boolean> {
    const res = this.db.prepare(`DELETE FROM attn_items WHERE id = ?`).run(id);
    return Number(res.changes) > 0;
  }

  async markAllDone(updatedAt: number): Promise<number> {
    const res = this.db
      .prepare(`UPDATE attn_items SET status = 'done', updated_at = ? WHERE status = 'open'`)
      .run(updatedAt);
    return Number(res.changes);
  }

  async getVersion(): Promise<string> {
    const row = this.db
      .prepare(`SELECT COUNT(*) AS cnt, COALESCE(MAX(updated_at), 0) AS max_u FROM attn_items`)
      .get() as { cnt?: number; max_u?: number } | undefined;
    return `sqlite-${row?.cnt ?? 0}-${row?.max_u ?? 0}`;
  }
}
