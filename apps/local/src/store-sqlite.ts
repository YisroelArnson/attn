import { DatabaseSync } from "node:sqlite";
import {
  type AgentRow,
  type AttnAgent,
  type AttnInvite,
  type AttnItem,
  type AttnRow,
  type InviteRow,
  type ListItemsFilter,
  type QueueStore,
  SQLITE_SCHEMA_SQL,
  type UpdateAgentInput,
  type UpdateItemInput,
  buildListQuery,
  rowToAgent,
  rowToInvite,
  rowToItem,
} from "@attn/core";

export class NodeSqliteQueueStore implements QueueStore {
  private readonly db: DatabaseSync;

  constructor(filename = "attn.db") {
    this.db = new DatabaseSync(filename);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec(SQLITE_SCHEMA_SQL);
    try {
      this.db.exec("ALTER TABLE attn_items ADD COLUMN snoozed_until INTEGER;");
    } catch {
      // column already exists
    }
    try {
      this.db.exec("ALTER TABLE attn_items ADD COLUMN pinned_at INTEGER;");
    } catch {
      // column already exists
    }
  }

  async create(item: AttnItem): Promise<AttnItem> {
    this.db
      .prepare(
        `INSERT INTO attn_items (
          id, text, context, kind, source, project, url, agent_id, status, reply, seen_at, snoozed_until, pinned_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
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
        item.updatedAt
      );
    return item;
  }

  async get(id: string): Promise<AttnItem | null> {
    const row = this.db
      .prepare(
        `SELECT id, text, context, kind, source, project, url, agent_id, status, reply, seen_at, snoozed_until, pinned_at, created_at, updated_at
         FROM attn_items WHERE id = ?`
      )
      .get(id) as unknown as AttnRow | undefined;
    return row ? rowToItem(row) : null;
  }

  async list(filter: ListItemsFilter = {}): Promise<AttnItem[]> {
    const { sql, params } = buildListQuery(filter);
    const rows = this.db
      .prepare(sql)
      .all(...(params as Array<string | number | null>)) as unknown as AttnRow[];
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
    if (patch.snoozedUntil !== undefined) {
      sets.push("snoozed_until = ?");
      params.push(patch.snoozedUntil);
    }
    if (patch.pinnedAt !== undefined) {
      sets.push("pinned_at = ?");
      params.push(patch.pinnedAt);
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

  // Agents
  async createAgent(agent: AttnAgent): Promise<AttnAgent> {
    this.db
      .prepare(
        `INSERT INTO attn_agents (
          id, name, role, project, token_hash, token_prefix, revoked_at, last_used_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        agent.id,
        agent.name,
        agent.role,
        agent.project,
        agent.tokenHash,
        agent.tokenPrefix,
        agent.revokedAt,
        agent.lastUsedAt,
        agent.createdAt,
        agent.updatedAt
      );
    return agent;
  }

  async getAgent(id: string): Promise<AttnAgent | null> {
    const row = this.db
      .prepare(
        `SELECT id, name, role, project, token_hash, token_prefix, revoked_at, last_used_at, created_at, updated_at
         FROM attn_agents WHERE id = ?`
      )
      .get(id) as unknown as AgentRow | undefined;
    return row ? rowToAgent(row) : null;
  }

  async getAgentByTokenHash(tokenHash: string): Promise<AttnAgent | null> {
    const row = this.db
      .prepare(
        `SELECT id, name, role, project, token_hash, token_prefix, revoked_at, last_used_at, created_at, updated_at
         FROM attn_agents WHERE token_hash = ?`
      )
      .get(tokenHash) as unknown as AgentRow | undefined;
    return row ? rowToAgent(row) : null;
  }

  async listAgents(): Promise<AttnAgent[]> {
    const rows = this.db
      .prepare(
        `SELECT id, name, role, project, token_hash, token_prefix, revoked_at, last_used_at, created_at, updated_at
         FROM attn_agents ORDER BY created_at DESC`
      )
      .all() as unknown as AgentRow[];
    return rows.map(rowToAgent);
  }

  async updateAgent(id: string, patch: UpdateAgentInput, updatedAt: number): Promise<AttnAgent | null> {
    const sets: string[] = ["updated_at = ?"];
    const params: Array<string | number | null> = [updatedAt];

    if (patch.name !== undefined) {
      sets.push("name = ?");
      params.push(patch.name);
    }
    if (patch.role !== undefined) {
      sets.push("role = ?");
      params.push(patch.role);
    }
    if (patch.project !== undefined) {
      sets.push("project = ?");
      params.push(patch.project);
    }
    if (patch.revokedAt !== undefined) {
      sets.push("revoked_at = ?");
      params.push(patch.revokedAt);
    }

    params.push(id);
    const res = this.db.prepare(`UPDATE attn_agents SET ${sets.join(", ")} WHERE id = ?`).run(...params);
    if (Number(res.changes) === 0) return null;
    return this.getAgent(id);
  }

  async touchAgentLastUsed(id: string, usedAt: number): Promise<void> {
    this.db.prepare(`UPDATE attn_agents SET last_used_at = ? WHERE id = ?`).run(usedAt, id);
  }

  async deleteAgent(id: string): Promise<boolean> {
    const res = this.db.prepare(`DELETE FROM attn_agents WHERE id = ?`).run(id);
    return Number(res.changes) > 0;
  }

  // Invites
  async createInvite(invite: AttnInvite): Promise<AttnInvite> {
    this.db
      .prepare(
        `INSERT INTO attn_invites (
          id, code_hash, name, role, project, expires_at, claimed_at, agent_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        invite.id,
        invite.codeHash,
        invite.name,
        invite.role,
        invite.project,
        invite.expiresAt,
        invite.claimedAt,
        invite.agentId,
        invite.createdAt
      );
    return invite;
  }

  async getInviteByCodeHash(codeHash: string): Promise<AttnInvite | null> {
    const row = this.db
      .prepare(
        `SELECT id, code_hash, name, role, project, expires_at, claimed_at, agent_id, created_at
         FROM attn_invites WHERE code_hash = ?`
      )
      .get(codeHash) as unknown as InviteRow | undefined;
    return row ? rowToInvite(row) : null;
  }

  async listActiveInvites(nowMs: number): Promise<AttnInvite[]> {
    const rows = this.db
      .prepare(
        `SELECT id, code_hash, name, role, project, expires_at, claimed_at, agent_id, created_at
         FROM attn_invites WHERE claimed_at IS NULL AND expires_at > ?
         ORDER BY created_at DESC`
      )
      .all(nowMs) as unknown as InviteRow[];
    return rows.map(rowToInvite);
  }

  async claimInviteByCodeHash(
    codeHash: string,
    agentTemplate: AttnAgent,
    claimedAt: number
  ): Promise<{ invite: AttnInvite; agent: AttnAgent } | null> {
    const res = this.db
      .prepare(
        `UPDATE attn_invites SET claimed_at = ?, agent_id = ?
         WHERE code_hash = ? AND claimed_at IS NULL AND expires_at > ?`
      )
      .run(claimedAt, agentTemplate.id, codeHash, claimedAt);
    if (Number(res.changes) === 0) return null;

    const row = this.db
      .prepare(
        `SELECT id, code_hash, name, role, project, expires_at, claimed_at, agent_id, created_at
         FROM attn_invites WHERE code_hash = ?`
      )
      .get(codeHash) as unknown as InviteRow | undefined;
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
    const res = this.db.prepare(`DELETE FROM attn_invites WHERE id = ?`).run(id);
    return Number(res.changes) > 0;
  }
}
