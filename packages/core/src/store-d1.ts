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
  buildListQuery,
  rowToAgent,
  rowToInvite,
  rowToItem,
} from "./store-sql.js";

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
          id, text, context, kind, source, project, url, agent_id, status, reply, seen_at, snoozed_until, pinned_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
        item.snoozedUntil,
        item.pinnedAt,
        item.createdAt,
        item.updatedAt
      )
      .run();
    return item;
  }

  async get(id: string): Promise<AttnItem | null> {
    const row = await this.db
      .prepare(
        `SELECT id, text, context, kind, source, project, url, agent_id, status, reply, seen_at, snoozed_until, pinned_at, created_at, updated_at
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
    const res = await this.db
      .prepare(`UPDATE attn_items SET ${sets.join(", ")} WHERE id = ?`)
      .bind(...params)
      .run();

    if ((res.meta?.changes ?? 0) === 0) return null;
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

  // Agents
  async createAgent(agent: AttnAgent): Promise<AttnAgent> {
    await this.db
      .prepare(
        `INSERT INTO attn_agents (
          id, name, role, project, token_hash, token_prefix, revoked_at, last_used_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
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
      )
      .run();
    return agent;
  }

  async getAgent(id: string): Promise<AttnAgent | null> {
    const row = await this.db
      .prepare(
        `SELECT id, name, role, project, token_hash, token_prefix, revoked_at, last_used_at, created_at, updated_at
         FROM attn_agents WHERE id = ?`
      )
      .bind(id)
      .first<AgentRow>();
    return row ? rowToAgent(row) : null;
  }

  async getAgentByTokenHash(tokenHash: string): Promise<AttnAgent | null> {
    const row = await this.db
      .prepare(
        `SELECT id, name, role, project, token_hash, token_prefix, revoked_at, last_used_at, created_at, updated_at
         FROM attn_agents WHERE token_hash = ?`
      )
      .bind(tokenHash)
      .first<AgentRow>();
    return row ? rowToAgent(row) : null;
  }

  async listAgents(): Promise<AttnAgent[]> {
    const res = await this.db
      .prepare(
        `SELECT id, name, role, project, token_hash, token_prefix, revoked_at, last_used_at, created_at, updated_at
         FROM attn_agents ORDER BY created_at DESC`
      )
      .all<AgentRow>();
    return (res.results ?? []).map(rowToAgent);
  }

  async updateAgent(id: string, patch: UpdateAgentInput, updatedAt: number): Promise<AttnAgent | null> {
    const sets: string[] = ["updated_at = ?"];
    const params: unknown[] = [updatedAt];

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
    const res = await this.db
      .prepare(`UPDATE attn_agents SET ${sets.join(", ")} WHERE id = ?`)
      .bind(...params)
      .run();
    if ((res.meta?.changes ?? 0) === 0) return null;
    return this.getAgent(id);
  }

  async touchAgentLastUsed(id: string, usedAt: number): Promise<void> {
    await this.db.prepare(`UPDATE attn_agents SET last_used_at = ? WHERE id = ?`).bind(usedAt, id).run();
  }

  async deleteAgent(id: string): Promise<boolean> {
    const res = await this.db.prepare(`DELETE FROM attn_agents WHERE id = ?`).bind(id).run();
    return (res.meta?.changes ?? 0) > 0;
  }

  // Invites
  async createInvite(invite: AttnInvite): Promise<AttnInvite> {
    await this.db
      .prepare(
        `INSERT INTO attn_invites (
          id, code_hash, name, role, project, expires_at, claimed_at, agent_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        invite.id,
        invite.codeHash,
        invite.name,
        invite.role,
        invite.project,
        invite.expiresAt,
        invite.claimedAt,
        invite.agentId,
        invite.createdAt
      )
      .run();
    return invite;
  }

  async getInviteByCodeHash(codeHash: string): Promise<AttnInvite | null> {
    const row = await this.db
      .prepare(
        `SELECT id, code_hash, name, role, project, expires_at, claimed_at, agent_id, created_at
         FROM attn_invites WHERE code_hash = ?`
      )
      .bind(codeHash)
      .first<InviteRow>();
    return row ? rowToInvite(row) : null;
  }

  async listActiveInvites(nowMs: number): Promise<AttnInvite[]> {
    const res = await this.db
      .prepare(
        `SELECT id, code_hash, name, role, project, expires_at, claimed_at, agent_id, created_at
         FROM attn_invites WHERE claimed_at IS NULL AND expires_at > ?
         ORDER BY created_at DESC`
      )
      .bind(nowMs)
      .all<InviteRow>();
    return (res.results ?? []).map(rowToInvite);
  }

  async claimInviteByCodeHash(
    codeHash: string,
    agentTemplate: AttnAgent,
    claimedAt: number
  ): Promise<{ invite: AttnInvite; agent: AttnAgent } | null> {
    const res = await this.db
      .prepare(
        `UPDATE attn_invites SET claimed_at = ?, agent_id = ?
         WHERE code_hash = ? AND claimed_at IS NULL AND expires_at > ?`
      )
      .bind(claimedAt, agentTemplate.id, codeHash, claimedAt)
      .run();
    if ((res.meta?.changes ?? 0) === 0) return null;

    const row = await this.db
      .prepare(
        `SELECT id, code_hash, name, role, project, expires_at, claimed_at, agent_id, created_at
         FROM attn_invites WHERE code_hash = ?`
      )
      .bind(codeHash)
      .first<InviteRow>();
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
    const res = await this.db.prepare(`DELETE FROM attn_invites WHERE id = ?`).bind(id).run();
    return (res.meta?.changes ?? 0) > 0;
  }
}
