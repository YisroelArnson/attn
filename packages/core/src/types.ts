export type AttnKind = "update" | "question";
export type AttnStatus = "open" | "done";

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
  reply?: string | null;
}

export interface ListItemsFilter {
  status?: AttnStatus | "all";
  kind?: AttnKind;
  project?: string;
  agentId?: string;
  limit?: number;
}

export interface QueueStore {
  create(item: AttnItem): Promise<AttnItem>;
  get(id: string): Promise<AttnItem | null>;
  list(filter?: ListItemsFilter): Promise<AttnItem[]>;
  update(id: string, patch: UpdateItemInput, updatedAt: number): Promise<AttnItem | null>;
  delete(id: string): Promise<boolean>;
  markAllDone(updatedAt: number): Promise<number>;
  getVersion(): Promise<string>;
}

export interface AttnAuthConfig {
  /**
   * Required for owner read/write/dismiss operations.
   * When unset (local dev), owner endpoints are open.
   */
  ownerToken?: string;
  /**
   * Optional write-only key for agent ingest.
   * - If set: POST /api/in/:writeKey (or X-Write-Key / Bearer) must match writeKey or ownerToken.
   * - If unset: POST /api/items is open (write-only; cannot read existing items).
   */
  writeKey?: string;
  /**
   * Optional token for scoped agent read-back (GET /api/agent/items?project=... or ?agentId=...).
   */
  agentReadToken?: string;
}
