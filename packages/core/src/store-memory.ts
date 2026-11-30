import type {
  AttnAgent,
  AttnInvite,
  AttnItem,
  ListItemsFilter,
  QueueStore,
  UpdateAgentInput,
  UpdateItemInput,
} from "./types.js";

export class MemoryQueueStore implements QueueStore {
  private items = new Map<string, AttnItem>();
  private agents = new Map<string, AttnAgent>();
  private invites = new Map<string, AttnInvite>();
  private version = 1;

  constructor(seed: AttnItem[] = []) {
    for (const item of seed) {
      this.items.set(item.id, { ...item });
    }
  }

  async create(item: AttnItem): Promise<AttnItem> {
    const copy = { ...item };
    this.items.set(copy.id, copy);
    this.version++;
    return copy;
  }

  async get(id: string): Promise<AttnItem | null> {
    const item = this.items.get(id);
    return item ? { ...item } : null;
  }

  async list(filter: ListItemsFilter = {}): Promise<AttnItem[]> {
    const status = filter.status ?? "open";
    const limit = Math.min(Math.max(filter.limit ?? 100, 1), 200);
    let results = Array.from(this.items.values());

    if (status !== "all") {
      results = results.filter((i) => i.status === status);
    }
    if (filter.kind) {
      results = results.filter((i) => i.kind === filter.kind);
    }
    if (filter.project) {
      results = results.filter((i) => i.project === filter.project);
    }
    if (filter.agentId) {
      results = results.filter((i) => i.agentId === filter.agentId);
    }

    results.sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
    return results.slice(0, limit).map((i) => ({ ...i }));
  }

  async update(id: string, patch: UpdateItemInput, updatedAt: number): Promise<AttnItem | null> {
    const existing = this.items.get(id);
    if (!existing) return null;
    const next: AttnItem = {
      ...existing,
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.seenAt !== undefined ? { seenAt: patch.seenAt } : {}),
      ...(patch.snoozedUntil !== undefined ? { snoozedUntil: patch.snoozedUntil } : {}),
      ...(patch.pinnedAt !== undefined ? { pinnedAt: patch.pinnedAt } : {}),
      ...(patch.reply !== undefined ? { reply: patch.reply } : {}),
      updatedAt,
    };
    this.items.set(id, next);
    this.version++;
    return { ...next };
  }

  async delete(id: string): Promise<boolean> {
    const removed = this.items.delete(id);
    if (removed) this.version++;
    return removed;
  }

  async markAllDone(updatedAt: number): Promise<number> {
    let count = 0;
    for (const [id, item] of this.items) {
      if (item.status === "open") {
        this.items.set(id, { ...item, status: "done", updatedAt });
        count++;
      }
    }
    if (count > 0) this.version++;
    return count;
  }

  async getVersion(): Promise<string> {
    return `mem-${this.version}-${this.items.size}`;
  }

  // Agents
  async createAgent(agent: AttnAgent): Promise<AttnAgent> {
    const copy = { ...agent };
    this.agents.set(copy.id, copy);
    return copy;
  }

  async getAgent(id: string): Promise<AttnAgent | null> {
    const found = this.agents.get(id);
    return found ? { ...found } : null;
  }

  async getAgentByTokenHash(tokenHash: string): Promise<AttnAgent | null> {
    for (const agent of this.agents.values()) {
      if (agent.tokenHash === tokenHash) return { ...agent };
    }
    return null;
  }

  async listAgents(): Promise<AttnAgent[]> {
    return Array.from(this.agents.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((a) => ({ ...a }));
  }

  async updateAgent(id: string, patch: UpdateAgentInput, updatedAt: number): Promise<AttnAgent | null> {
    const existing = this.agents.get(id);
    if (!existing) return null;
    const next: AttnAgent = {
      ...existing,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.role !== undefined ? { role: patch.role } : {}),
      ...(patch.project !== undefined ? { project: patch.project } : {}),
      ...(patch.revokedAt !== undefined ? { revokedAt: patch.revokedAt } : {}),
      updatedAt,
    };
    this.agents.set(id, next);
    return { ...next };
  }

  async touchAgentLastUsed(id: string, usedAt: number): Promise<void> {
    const existing = this.agents.get(id);
    if (existing) {
      this.agents.set(id, { ...existing, lastUsedAt: usedAt });
    }
  }

  async deleteAgent(id: string): Promise<boolean> {
    return this.agents.delete(id);
  }

  // Invites
  async createInvite(invite: AttnInvite): Promise<AttnInvite> {
    const copy = { ...invite };
    this.invites.set(copy.id, copy);
    return copy;
  }

  async getInviteByCodeHash(codeHash: string): Promise<AttnInvite | null> {
    for (const invite of this.invites.values()) {
      if (invite.codeHash === codeHash) return { ...invite };
    }
    return null;
  }

  async listActiveInvites(nowMs: number): Promise<AttnInvite[]> {
    return Array.from(this.invites.values())
      .filter((inv) => inv.claimedAt === null && inv.expiresAt > nowMs)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((inv) => ({ ...inv }));
  }

  async claimInviteByCodeHash(
    codeHash: string,
    agentTemplate: AttnAgent,
    claimedAt: number
  ): Promise<{ invite: AttnInvite; agent: AttnAgent } | null> {
    for (const [id, invite] of this.invites) {
      if (invite.codeHash === codeHash) {
        if (invite.claimedAt !== null || invite.expiresAt <= claimedAt) {
          return null;
        }
        const resolvedName = agentTemplate.name.trim() || invite.name.trim() || "agent";
        const agent: AttnAgent = {
          ...agentTemplate,
          name: resolvedName,
          role: invite.role,
          project: invite.project,
        };
        const claimedInvite: AttnInvite = {
          ...invite,
          name: resolvedName,
          claimedAt,
          agentId: agent.id,
        };
        this.invites.set(id, claimedInvite);
        this.agents.set(agent.id, agent);
        return { invite: { ...claimedInvite }, agent: { ...agent } };
      }
    }
    return null;
  }

  async deleteInvite(id: string): Promise<boolean> {
    return this.invites.delete(id);
  }
}
