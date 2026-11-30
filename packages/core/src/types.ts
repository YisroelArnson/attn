export type AttnKind = "update" | "question";
export type AttnStatus = "open" | "done";

/**
 * Permission levels for connected agent/bot tokens:
 * - write:    POST /api/items only (cannot read anything)
 * - read_own: POST /api/items + read only items created by this bot
 * - read_all: POST /api/items + read the entire board (read-only on existing items)
 * - admin:    POST /api/items + read entire board + mark items done/reopen
 */
export type AgentRole = "write" | "read_own" | "read_all" | "admin";

export interface AttnItem {
  id: string;
  text: string;
  context: string | null;
  kind: AttnKind;
  source: string | null;
  project: string | null;
  url: string | null;
  agentId: string | null;
  status: AttnStatus;
  reply: string | null;
  seenAt: number | null;
  snoozedUntil: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface CreateItemInput {
  text: string;
  context?: string | null;
  kind?: AttnKind;
  source?: string | null;
  project?: string | null;
  url?: string | null;
  agentId?: string | null;
}

export interface UpdateItemInput {
  status?: AttnStatus;
  seenAt?: number | null;
  snoozedUntil?: number | null;
  reply?: string | null;
}

export interface ListItemsFilter {
  status?: AttnStatus | "all";
  kind?: AttnKind;
  project?: string;
  agentId?: string;
  limit?: number;
}

export interface AttnAgent {
  id: string;
  name: string;
  role: AgentRole;
  project: string | null;
  tokenHash: string;
  tokenPrefix: string;
  revokedAt: number | null;
  lastUsedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export type PublicAttnAgent = Omit<AttnAgent, "tokenHash">;

export interface UpdateAgentInput {
  name?: string;
  role?: AgentRole;
  project?: string | null;
  revokedAt?: number | null;
}

export interface AttnInvite {
  id: string;
  codeHash: string;
  name: string;
  role: AgentRole;
  project: string | null;
  expiresAt: number;
  claimedAt: number | null;
  agentId: string | null;
  createdAt: number;
}

export type PublicAttnInvite = Omit<AttnInvite, "codeHash">;

export interface QueueStore {
  // Queue items
  create(item: AttnItem): Promise<AttnItem>;
  get(id: string): Promise<AttnItem | null>;
  list(filter?: ListItemsFilter): Promise<AttnItem[]>;
  update(id: string, patch: UpdateItemInput, updatedAt: number): Promise<AttnItem | null>;
  delete(id: string): Promise<boolean>;
  markAllDone(updatedAt: number): Promise<number>;
  getVersion(): Promise<string>;

  // Connected agents (bots)
  createAgent(agent: AttnAgent): Promise<AttnAgent>;
  getAgent(id: string): Promise<AttnAgent | null>;
  getAgentByTokenHash(tokenHash: string): Promise<AttnAgent | null>;
  listAgents(): Promise<AttnAgent[]>;
  updateAgent(id: string, patch: UpdateAgentInput, updatedAt: number): Promise<AttnAgent | null>;
  touchAgentLastUsed(id: string, usedAt: number): Promise<void>;
  deleteAgent(id: string): Promise<boolean>;

  // One-time invite links
  createInvite(invite: AttnInvite): Promise<AttnInvite>;
  listActiveInvites(nowMs: number): Promise<AttnInvite[]>;
  claimInviteByCodeHash(
    codeHash: string,
    agent: AttnAgent,
    claimedAt: number
  ): Promise<{ invite: AttnInvite; agent: AttnAgent } | null>;
  deleteInvite(id: string): Promise<boolean>;
}

export interface AttnAuthConfig {
  /**
   * Required for owner read/write/dismiss and agent management operations.
   * When unset (local dev), owner endpoints are open.
   */
  ownerToken?: string;
  /**
   * Optional static write-only key for agent ingest.
   * - If set: POST /api/in/:writeKey (or X-Write-Key / Bearer) must match writeKey, ownerToken, or a valid bot token.
   * - If unset: POST /api/items is open (write-only; cannot read existing items).
   */
  writeKey?: string;
  /**
   * Optional legacy static token for scoped agent read-back (GET /api/agent/items?project=... or ?agentId=...).
   */
  agentReadToken?: string;
}
