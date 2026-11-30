import type {
  AttnAgent,
  AttnInvite,
  AttnItem,
  ListItemsFilter,
  QueueStore,
  UpdateAgentInput,
  UpdateItemInput,
} from "./types.js";
import {
  type AgentRow,
  type AttnRow,
  type InviteRow,
  SQLITE_SCHEMA_SQL,
  buildListQuery,
  rowToAgent,
  rowToInvite,
  rowToItem,
} from "./store-sql.js";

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
    try {
      await this.client.execute(`ALTER TABLE attn_items ADD COLUMN snoozed_until INTEGER`);
    } catch {
      // column already exists
    }
    try {
      await this.client.execute(`ALTER TABLE attn_items ADD COLUMN pinned_at INTEGER`);
    } catch {
      // column already exists
    }
    this.initialized = true;
  }

  async create(item: AttnItem): Promise<AttnItem> {
    await this.ensureSchema();
    await this.client.execute({
      sql: `INSERT INTO attn_items (
        id, text, context, kind, source, project, url, agent_id, status, reply, seen_at, snoozed_until, pinned_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        item.snoozedUntil,
        item.pinnedAt,
        item.createdAt,
        item.updatedAt,
      ],
    });
    return item;
  }

  async get(id: string): Promise<AttnItem | null> {
    await this.ensureSchema();
    const res = await this.client.execute({
      sql: `SELECT id, text, context, kind, source, project, url, agent_id, status, reply, seen_at, snoozed_until, pinned_at, created_at, updated_at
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
    if (patch.snoozedUntil !== undefined) {
      sets.push("snoozed_until = ?");
      args.push(patch.snoozedUntil);
    }
    if (patch.pinnedAt !== undefined) {
      sets.push("pinned_at = ?");
      args.push(patch.pinnedAt);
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

  // Agents
  async createAgent(agent: AttnAgent): Promise<AttnAgent> {
    await this.ensureSchema();
    await this.client.execute({
      sql: `INSERT INTO attn_agents (
        id, name, role, project, token_hash, token_prefix, revoked_at, last_used_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        agent.id,
        agent.name,
        agent.role,
        agent.project,
        agent.tokenHash,
        agent.tokenPrefix,
        agent.revokedAt,
        agent.lastUsedAt,
        agent.createdAt,
        agent.updatedAt,
      ],
    });
    return agent;
  }

  async getAgent(id: string): Promise<AttnAgent | null> {
    await this.ensureSchema();
    const res = await this.client.execute({
      sql: `SELECT id, name, role, project, token_hash, token_prefix, revoked_at, last_used_at, created_at, updated_at
            FROM attn_agents WHERE id = ?`,
      args: [id],
    });
    const row = res.rows[0] as unknown as AgentRow | undefined;
    return row ? rowToAgent(row) : null;
  }

  async getAgentByTokenHash(tokenHash: string): Promise<AttnAgent | null> {
    await this.ensureSchema();
    const res = await this.client.execute({
      sql: `SELECT id, name, role, project, token_hash, token_prefix, revoked_at, last_used_at, created_at, updated_at
            FROM attn_agents WHERE token_hash = ?`,
      args: [tokenHash],
    });
    const row = res.rows[0] as unknown as AgentRow | undefined;
    return row ? rowToAgent(row) : null;
  }

  async listAgents(): Promise<AttnAgent[]> {
    await this.ensureSchema();
    const res = await this.client.execute(
      `SELECT id, name, role, project, token_hash, token_prefix, revoked_at, last_used_at, created_at, updated_at
       FROM attn_agents ORDER BY created_at DESC`
    );
    return res.rows.map((r) => rowToAgent(r as unknown as AgentRow));
  }

  async updateAgent(id: string, patch: UpdateAgentInput, updatedAt: number): Promise<AttnAgent | null> {
    await this.ensureSchema();
    const sets: string[] = ["updated_at = ?"];
    const args: unknown[] = [updatedAt];

    if (patch.name !== undefined) {
      sets.push("name = ?");
      args.push(patch.name);
    }
    if (patch.role !== undefined) {
      sets.push("role = ?");
      args.push(patch.role);
    }
    if (patch.project !== undefined) {
      sets.push("project = ?");
      args.push(patch.project);
    }
    if (patch.revokedAt !== undefined) {
      sets.push("revoked_at = ?");
      args.push(patch.revokedAt);
    }

    args.push(id);
    const res = await this.client.execute({
      sql: `UPDATE attn_agents SET ${sets.join(", ")} WHERE id = ?`,
      args,
    });
    if (res.rowsAffected === 0) return null;
    return this.getAgent(id);
  }

  async touchAgentLastUsed(id: string, usedAt: number): Promise<void> {
    await this.ensureSchema();
    await this.client.execute({
      sql: `UPDATE attn_agents SET last_used_at = ? WHERE id = ?`,
      args: [usedAt, id],
    });
  }

  async deleteAgent(id: string): Promise<boolean> {
    await this.ensureSchema();
    const res = await this.client.execute({
      sql: `DELETE FROM attn_agents WHERE id = ?`,
      args: [id],
    });
    return res.rowsAffected > 0;
  }

  // Invites
  async createInvite(invite: AttnInvite): Promise<AttnInvite> {
    await this.ensureSchema();
    await this.client.execute({
      sql: `INSERT INTO attn_invites (
        id, code_hash, name, role, project, expires_at, claimed_at, agent_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        invite.id,
        invite.codeHash,
        invite.name,
        invite.role,
        invite.project,
        invite.expiresAt,
        invite.claimedAt,
        invite.agentId,
        invite.createdAt,
      ],
    });
    return invite;
  }

  async getInviteByCodeHash(codeHash: string): Promise<AttnInvite | null> {
    await this.ensureSchema();
    const res = await this.client.execute({
      sql: `SELECT id, code_hash, name, role, project, expires_at, claimed_at, agent_id, created_at
            FROM attn_invites WHERE code_hash = ?`,
      args: [codeHash],
    });
    const row = res.rows[0] as unknown as InviteRow | undefined;
    return row ? rowToInvite(row) : null;
  }

  async listActiveInvites(nowMs: number): Promise<AttnInvite[]> {
    await this.ensureSchema();
    const res = await this.client.execute({
      sql: `SELECT id, code_hash, name, role, project, expires_at, claimed_at, agent_id, created_at
            FROM attn_invites WHERE claimed_at IS NULL AND expires_at > ?
            ORDER BY created_at DESC`,
      args: [nowMs],
    });
    return res.rows.map((r) => rowToInvite(r as unknown as InviteRow));
  }

  async claimInviteByCodeHash(
    codeHash: string,
    agentTemplate: AttnAgent,
    claimedAt: number
  ): Promise<{ invite: AttnInvite; agent: AttnAgent } | null> {
    await this.ensureSchema();
    const res = await this.client.execute({
      sql: `UPDATE attn_invites SET claimed_at = ?, agent_id = ?
            WHERE code_hash = ? AND claimed_at IS NULL AND expires_at > ?`,
      args: [claimedAt, agentTemplate.id, codeHash, claimedAt],
    });
    if (res.rowsAffected === 0) return null;

    const found = await this.client.execute({
      sql: `SELECT id, code_hash, name, role, project, expires_at, claimed_at, agent_id, created_at
            FROM attn_invites WHERE code_hash = ?`,
      args: [codeHash],
    });
    const row = found.rows[0] as unknown as InviteRow | undefined;
    if (!row) return null;

    const invite = rowToInvite(row);
    const resolvedName = agentTemplate.name.trim() || invite.name.trim() || "agent";
    const agent: AttnAgent = {
      ...agentTemplate,
      name: resolvedName,
      role: invite.role,
      project: invite.project,
    };
    await this.createAgent(agent);
    return { invite: { ...invite, name: resolvedName }, agent };
  }

  async deleteInvite(id: string): Promise<boolean> {
    await this.ensureSchema();
    const res = await this.client.execute({
      sql: `DELETE FROM attn_invites WHERE id = ?`,
      args: [id],
    });
    return res.rowsAffected > 0;
  }
}
