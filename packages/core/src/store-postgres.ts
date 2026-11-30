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
  POSTGRES_SCHEMA_SQL,
  buildListQuery,
  rowToAgent,
  rowToInvite,
  rowToItem,
} from "./store-sql.js";

export type PostgresQueryFn = (
  sql: string,
  params?: unknown[]
) => Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }>;

export class PostgresQueueStore implements QueueStore {
  private initialized = false;

  constructor(private readonly query: PostgresQueryFn) {}

  private async ensureSchema(): Promise<void> {
    if (this.initialized) return;
    const statements = POSTGRES_SCHEMA_SQL.split(";")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const sql of statements) {
      await this.query(sql);
    }
    this.initialized = true;
  }

  async create(item: AttnItem): Promise<AttnItem> {
    await this.ensureSchema();
    await this.query(
      `INSERT INTO attn_items (
        id, text, context, kind, source, project, url, agent_id, status, reply, seen_at, snoozed_until, pinned_at, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [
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
      ]
    );
    return item;
  }

  async get(id: string): Promise<AttnItem | null> {
    await this.ensureSchema();
    const res = await this.query(
      `SELECT id, text, context, kind, source, project, url, agent_id, status, reply, seen_at, snoozed_until, pinned_at, created_at, updated_at
       FROM attn_items WHERE id = $1`,
      [id]
    );
    const row = res.rows[0] as unknown as AttnRow | undefined;
    return row ? rowToItem(row) : null;
  }

  async list(filter: ListItemsFilter = {}): Promise<AttnItem[]> {
    await this.ensureSchema();
    const { sql, params } = buildListQuery(filter, (i) => `$${i}`);
    const res = await this.query(sql, params);
    return res.rows.map((r) => rowToItem(r as unknown as AttnRow));
  }

  async update(id: string, patch: UpdateItemInput, updatedAt: number): Promise<AttnItem | null> {
    await this.ensureSchema();
    const sets: string[] = ["updated_at = $1"];
    const params: unknown[] = [updatedAt];

    if (patch.status !== undefined) {
      params.push(patch.status);
      sets.push(`status = $${params.length}`);
    }
    if (patch.seenAt !== undefined) {
      params.push(patch.seenAt);
      sets.push(`seen_at = $${params.length}`);
    }
    if (patch.snoozedUntil !== undefined) {
      params.push(patch.snoozedUntil);
      sets.push(`snoozed_until = $${params.length}`);
    }
    if (patch.pinnedAt !== undefined) {
      params.push(patch.pinnedAt);
      sets.push(`pinned_at = $${params.length}`);
    }
    if (patch.reply !== undefined) {
      params.push(patch.reply);
      sets.push(`reply = $${params.length}`);
    }

    params.push(id);
    const res = await this.query(
      `UPDATE attn_items SET ${sets.join(", ")} WHERE id = $${params.length}
       RETURNING id, text, context, kind, source, project, url, agent_id, status, reply, seen_at, snoozed_until, pinned_at, created_at, updated_at`,
      params
    );
    const row = res.rows[0] as unknown as AttnRow | undefined;
    return row ? rowToItem(row) : null;
  }

  async delete(id: string): Promise<boolean> {
    await this.ensureSchema();
    const res = await this.query(`DELETE FROM attn_items WHERE id = $1`, [id]);
    return (res.rowCount ?? 0) > 0;
  }

  async markAllDone(updatedAt: number): Promise<number> {
    await this.ensureSchema();
    const res = await this.query(
      `UPDATE attn_items SET status = 'done', updated_at = $1 WHERE status = 'open'`,
      [updatedAt]
    );
    return res.rowCount ?? 0;
  }

  async getVersion(): Promise<string> {
    await this.ensureSchema();
    const res = await this.query(
      `SELECT COUNT(*)::bigint AS cnt, COALESCE(MAX(updated_at), 0)::bigint AS max_u FROM attn_items`
    );
    const row = res.rows[0] as { cnt?: string | number; max_u?: string | number } | undefined;
    return `pg-${row?.cnt ?? 0}-${row?.max_u ?? 0}`;
  }

  // Agents
  async createAgent(agent: AttnAgent): Promise<AttnAgent> {
    await this.ensureSchema();
    await this.query(
      `INSERT INTO attn_agents (
        id, name, role, project, token_hash, token_prefix, revoked_at, last_used_at, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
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
      ]
    );
    return agent;
  }

  async getAgent(id: string): Promise<AttnAgent | null> {
    await this.ensureSchema();
    const res = await this.query(
      `SELECT id, name, role, project, token_hash, token_prefix, revoked_at, last_used_at, created_at, updated_at
       FROM attn_agents WHERE id = $1`,
      [id]
    );
    const row = res.rows[0] as unknown as AgentRow | undefined;
    return row ? rowToAgent(row) : null;
  }

  async getAgentByTokenHash(tokenHash: string): Promise<AttnAgent | null> {
    await this.ensureSchema();
    const res = await this.query(
      `SELECT id, name, role, project, token_hash, token_prefix, revoked_at, last_used_at, created_at, updated_at
       FROM attn_agents WHERE token_hash = $1`,
      [tokenHash]
    );
    const row = res.rows[0] as unknown as AgentRow | undefined;
    return row ? rowToAgent(row) : null;
  }

  async listAgents(): Promise<AttnAgent[]> {
    await this.ensureSchema();
    const res = await this.query(
      `SELECT id, name, role, project, token_hash, token_prefix, revoked_at, last_used_at, created_at, updated_at
       FROM attn_agents ORDER BY created_at DESC`
    );
    return res.rows.map((r) => rowToAgent(r as unknown as AgentRow));
  }

  async updateAgent(id: string, patch: UpdateAgentInput, updatedAt: number): Promise<AttnAgent | null> {
    await this.ensureSchema();
    const sets: string[] = ["updated_at = $1"];
    const params: unknown[] = [updatedAt];

    if (patch.name !== undefined) {
      params.push(patch.name);
      sets.push(`name = $${params.length}`);
    }
    if (patch.role !== undefined) {
      params.push(patch.role);
      sets.push(`role = $${params.length}`);
    }
    if (patch.project !== undefined) {
      params.push(patch.project);
      sets.push(`project = $${params.length}`);
    }
    if (patch.revokedAt !== undefined) {
      params.push(patch.revokedAt);
      sets.push(`revoked_at = $${params.length}`);
    }

    params.push(id);
    const res = await this.query(
      `UPDATE attn_agents SET ${sets.join(", ")} WHERE id = $${params.length}
       RETURNING id, name, role, project, token_hash, token_prefix, revoked_at, last_used_at, created_at, updated_at`,
      params
    );
    const row = res.rows[0] as unknown as AgentRow | undefined;
    return row ? rowToAgent(row) : null;
  }

  async touchAgentLastUsed(id: string, usedAt: number): Promise<void> {
    await this.ensureSchema();
    await this.query(`UPDATE attn_agents SET last_used_at = $1 WHERE id = $2`, [usedAt, id]);
  }

  async deleteAgent(id: string): Promise<boolean> {
    await this.ensureSchema();
    const res = await this.query(`DELETE FROM attn_agents WHERE id = $1`, [id]);
    return (res.rowCount ?? 0) > 0;
  }

  // Invites
  async createInvite(invite: AttnInvite): Promise<AttnInvite> {
    await this.ensureSchema();
    await this.query(
      `INSERT INTO attn_invites (
        id, code_hash, name, role, project, expires_at, claimed_at, agent_id, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        invite.id,
        invite.codeHash,
        invite.name,
        invite.role,
        invite.project,
        invite.expiresAt,
        invite.claimedAt,
        invite.agentId,
        invite.createdAt,
      ]
    );
    return invite;
  }

  async getInviteByCodeHash(codeHash: string): Promise<AttnInvite | null> {
    await this.ensureSchema();
    const res = await this.query(
      `SELECT id, code_hash, name, role, project, expires_at, claimed_at, agent_id, created_at
       FROM attn_invites WHERE code_hash = $1`,
      [codeHash]
    );
    const row = res.rows[0] as unknown as InviteRow | undefined;
    return row ? rowToInvite(row) : null;
  }

  async listActiveInvites(nowMs: number): Promise<AttnInvite[]> {
    await this.ensureSchema();
    const res = await this.query(
      `SELECT id, code_hash, name, role, project, expires_at, claimed_at, agent_id, created_at
       FROM attn_invites WHERE claimed_at IS NULL AND expires_at > $1
       ORDER BY created_at DESC`,
      [nowMs]
    );
    return res.rows.map((r) => rowToInvite(r as unknown as InviteRow));
  }

  async claimInviteByCodeHash(
    codeHash: string,
    agentTemplate: AttnAgent,
    claimedAt: number
  ): Promise<{ invite: AttnInvite; agent: AttnAgent } | null> {
    await this.ensureSchema();
    const res = await this.query(
      `UPDATE attn_invites SET claimed_at = $1, agent_id = $2
       WHERE code_hash = $3 AND claimed_at IS NULL AND expires_at > $4
       RETURNING id, code_hash, name, role, project, expires_at, claimed_at, agent_id, created_at`,
      [claimedAt, agentTemplate.id, codeHash, claimedAt]
    );
    const row = res.rows[0] as unknown as InviteRow | undefined;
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
    const res = await this.query(`DELETE FROM attn_invites WHERE id = $1`, [id]);
    return (res.rowCount ?? 0) > 0;
  }
}
