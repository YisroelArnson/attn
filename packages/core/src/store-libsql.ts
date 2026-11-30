import type { AttnItem, ListItemsFilter, QueueStore, UpdateItemInput } from "./types.js";
import { type AttnRow, SQLITE_SCHEMA_SQL, buildListQuery, rowToItem } from "./store-sql.js";

export interface LibSqlClientLike {
  execute(stmt: { sql: string; args?: unknown[] } | string): Promise<{
    rows: Record<string, unknown>[];
    rowsAffected: number;
  }>;
}

export class LibSqlQueueStore implements QueueStore {
  private initialized = false;

  constructor(private readonly client: LibSqlClientLike) {}

  private async ensureSchema(): Promise<void> {
    if (this.initialized) return;
    const statements = SQLITE_SCHEMA_SQL.split(";")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const sql of statements) {
      await this.client.execute(sql);
    }
    this.initialized = true;
  }

  async create(item: AttnItem): Promise<AttnItem> {
    await this.ensureSchema();
    await this.client.execute({
      sql: `INSERT INTO attn_items (
        id, text, context, kind, source, project, url, agent_id, status, reply, seen_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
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
        item.updatedAt,
      ],
    });
    return item;
  }

  async get(id: string): Promise<AttnItem | null> {
    await this.ensureSchema();
    const res = await this.client.execute({
      sql: `SELECT id, text, context, kind, source, project, url, agent_id, status, reply, seen_at, created_at, updated_at
            FROM attn_items WHERE id = ?`,
      args: [id],
    });
    const row = res.rows[0] as unknown as AttnRow | undefined;
    return row ? rowToItem(row) : null;
  }

  async list(filter: ListItemsFilter = {}): Promise<AttnItem[]> {
    await this.ensureSchema();
    const { sql, params } = buildListQuery(filter);
    const res = await this.client.execute({ sql, args: params });
    return res.rows.map((r) => rowToItem(r as unknown as AttnRow));
  }

  async update(id: string, patch: UpdateItemInput, updatedAt: number): Promise<AttnItem | null> {
    await this.ensureSchema();
    const sets: string[] = ["updated_at = ?"];
    const args: unknown[] = [updatedAt];

    if (patch.status !== undefined) {
      sets.push("status = ?");
      args.push(patch.status);
    }
    if (patch.seenAt !== undefined) {
      sets.push("seen_at = ?");
      args.push(patch.seenAt);
    }
    if (patch.reply !== undefined) {
      sets.push("reply = ?");
      args.push(patch.reply);
    }

    args.push(id);
    const res = await this.client.execute({
      sql: `UPDATE attn_items SET ${sets.join(", ")} WHERE id = ?`,
      args,
    });
    if (res.rowsAffected === 0) return null;
    return this.get(id);
  }

  async delete(id: string): Promise<boolean> {
    await this.ensureSchema();
    const res = await this.client.execute({
      sql: `DELETE FROM attn_items WHERE id = ?`,
      args: [id],
    });
    return res.rowsAffected > 0;
  }

  async markAllDone(updatedAt: number): Promise<number> {
    await this.ensureSchema();
    const res = await this.client.execute({
      sql: `UPDATE attn_items SET status = 'done', updated_at = ? WHERE status = 'open'`,
      args: [updatedAt],
    });
    return res.rowsAffected;
  }

  async getVersion(): Promise<string> {
    await this.ensureSchema();
    const res = await this.client.execute(
      `SELECT COUNT(*) AS cnt, COALESCE(MAX(updated_at), 0) AS max_u FROM attn_items`
    );
    const row = res.rows[0] as { cnt?: number; max_u?: number } | undefined;
    return `libsql-${row?.cnt ?? 0}-${row?.max_u ?? 0}`;
  }
}
