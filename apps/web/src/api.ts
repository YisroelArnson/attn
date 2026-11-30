export type AttnKind = "update" | "question";
export type AttnStatus = "open" | "done";
export type AgentRole = "write" | "read_own" | "read_all" | "admin";
export type SimpleAccess = "read_own" | "admin";

export function toSimpleAccess(role: AgentRole): SimpleAccess {
  return role === "admin" || role === "read_all" ? "admin" : "read_own";
}

export interface AttnAgent {
  id: string;
  name: string;
  role: AgentRole;
  project: string | null;
  tokenPrefix: string;
  revokedAt: number | null;
  lastUsedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface AttnInvite {
  id: string;
  name: string;
  role: AgentRole;
  project: string | null;
  expiresAt: number;
  claimedAt: number | null;
  agentId: string | null;
  createdAt: number;
}

export interface CreatedInviteResponse {
  invite: AttnInvite;
  claimUrl: string;
  setupPrompt?: string;
  botPrompt: string;
  localAgentPrompt: string;
}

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
  pinnedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface ConnectionConfig {
  baseUrl: string; // empty string = same origin (uses HttpOnly session cookie)
  ownerToken: string; // only used for cross-origin custom server URLs or initial migration
}

export interface SessionStatus {
  authenticated: boolean;
  mode: "cookie" | "bearer" | "open-local" | "none";
  configured: boolean;
}

const STORAGE_KEY = "attn.connection.v1";

export function loadConnection(): ConnectionConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ConnectionConfig>;
      return {
        baseUrl: typeof parsed.baseUrl === "string" ? parsed.baseUrl.replace(/\/+$/, "") : "",
        ownerToken: typeof parsed.ownerToken === "string" ? parsed.ownerToken : "",
      };
    }
  } catch {
    // ignore storage errors
  }
  return { baseUrl: "", ownerToken: "" };
}

export function saveConnection(config: ConnectionConfig): void {
  const cleanBase = config.baseUrl.trim().replace(/\/+$/, "");
  // Never persist ownerToken in localStorage when using same-origin HttpOnly cookie auth
  const clean: ConnectionConfig = {
    baseUrl: cleanBase,
    ownerToken: cleanBase ? config.ownerToken.trim() : "",
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
}

function apiUrl(config: ConnectionConfig, path: string): string {
  return `${config.baseUrl}${path}`;
}

function authHeaders(config: ConnectionConfig, extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (config.ownerToken) {
    headers["Authorization"] = `Bearer ${config.ownerToken}`;
  }
  return headers;
}

function requestInit(config: ConnectionConfig, init: RequestInit = {}): RequestInit {
  return {
    ...init,
    credentials: config.baseUrl ? "omit" : "same-origin",
  };
}

export class UnauthorizedError extends Error {
  constructor() {
    super("Sign in with your owner token in Settings.");
    this.name = "UnauthorizedError";
  }
}

export async function fetchSession(config: ConnectionConfig): Promise<SessionStatus> {
  const res = await fetch(
    apiUrl(config, `/api/session`),
    requestInit(config, { headers: authHeaders(config) })
  );
  if (!res.ok) {
    return { authenticated: false, mode: "none", configured: res.status !== 503 };
  }
  return (await res.json()) as SessionStatus;
}

export async function signInSession(config: ConnectionConfig, token: string): Promise<void> {
  const res = await fetch(
    apiUrl(config, `/api/session`),
    requestInit(config, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: token.trim() }),
    })
  );
  if (res.status === 401) throw new Error("Invalid owner token.");
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `Sign in failed (${res.status})`);
  }
}

export async function signOutSession(config: ConnectionConfig): Promise<void> {
  await fetch(apiUrl(config, `/api/session`), requestInit(config, { method: "DELETE" }));
}

export async function fetchItems(
  config: ConnectionConfig,
  opts: { status: AttnStatus; etag?: string }
): Promise<{ notModified: true } | { notModified: false; items: AttnItem[]; etag: string | null }> {
  const headers = authHeaders(config, opts.etag ? { "If-None-Match": opts.etag } : undefined);
  const res = await fetch(
    apiUrl(config, `/api/items?status=${opts.status}&limit=100`),
    requestInit(config, { headers })
  );
  if (res.status === 304) {
    return { notModified: true };
  }
  if (res.status === 401) {
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `Failed to fetch items (${res.status})`);
  }
  const data = (await res.json()) as { items: AttnItem[] };
  return {
    notModified: false,
    items: data.items,
    etag: res.headers.get("ETag"),
  };
}

export interface ItemPatch {
  status?: AttnStatus;
  seenAt?: number | null;
  snoozedUntil?: number | null;
  pinnedAt?: number | null;
  reply?: string | null;
}

export async function patchItem(config: ConnectionConfig, id: string, patch: ItemPatch): Promise<AttnItem> {
  const res = await fetch(
    apiUrl(config, `/api/items/${encodeURIComponent(id)}`),
    requestInit(config, {
      method: "PATCH",
      headers: authHeaders(config, { "Content-Type": "application/json" }),
      body: JSON.stringify(patch),
    })
  );
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) throw new Error(`Failed to update item (${res.status})`);
  const data = (await res.json()) as { item: AttnItem };
  return data.item;
}

export async function deleteItem(config: ConnectionConfig, id: string): Promise<void> {
  const res = await fetch(
    apiUrl(config, `/api/items/${encodeURIComponent(id)}`),
    requestInit(config, {
      method: "DELETE",
      headers: authHeaders(config),
    })
  );
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) throw new Error(`Failed to delete item (${res.status})`);
}

export async function sendTestItem(config: ConnectionConfig, text: string, context: string): Promise<AttnItem> {
  const res = await fetch(
    apiUrl(config, `/api/items`),
    requestInit(config, {
      method: "POST",
      headers: authHeaders(config, { "Content-Type": "application/json" }),
      body: JSON.stringify({
        text,
        context: context || null,
        kind: "update",
        source: context ? "attn-web" : "you",
        project: context ? "test" : "Notes",
        url: context ? window.location.origin : null,
      }),
    })
  );
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) throw new Error(`Failed to send item (${res.status})`);
  const data = (await res.json()) as { item: AttnItem };
  return data.item;
}

export async function fetchAgents(config: ConnectionConfig): Promise<AttnAgent[]> {
  const res = await fetch(
    apiUrl(config, `/api/agents`),
    requestInit(config, { headers: authHeaders(config) })
  );
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) throw new Error(`Failed to load agents (${res.status})`);
  const data = (await res.json()) as { agents: AttnAgent[] };
  return data.agents;
}

export async function updateAgent(
  config: ConnectionConfig,
  id: string,
  patch: { role?: AgentRole; revoked?: boolean; name?: string; project?: string | null }
): Promise<AttnAgent> {
  const res = await fetch(
    apiUrl(config, `/api/agents/${encodeURIComponent(id)}`),
    requestInit(config, {
      method: "PATCH",
      headers: authHeaders(config, { "Content-Type": "application/json" }),
      body: JSON.stringify(patch),
    })
  );
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) throw new Error(`Failed to update agent (${res.status})`);
  const data = (await res.json()) as { agent: AttnAgent };
  return data.agent;
}

export async function deleteAgent(config: ConnectionConfig, id: string): Promise<void> {
  const res = await fetch(
    apiUrl(config, `/api/agents/${encodeURIComponent(id)}`),
    requestInit(config, {
      method: "DELETE",
      headers: authHeaders(config),
    })
  );
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) throw new Error(`Failed to remove agent (${res.status})`);
}

export async function fetchInvites(config: ConnectionConfig): Promise<AttnInvite[]> {
  const res = await fetch(
    apiUrl(config, `/api/invites`),
    requestInit(config, { headers: authHeaders(config) })
  );
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) throw new Error(`Failed to load invites (${res.status})`);
  const data = (await res.json()) as { invites: AttnInvite[] };
  return data.invites;
}

export async function createInvite(
  config: ConnectionConfig,
  input: { name?: string; role?: AgentRole; project?: string; ttlMinutes?: number } = {}
): Promise<CreatedInviteResponse> {
  const res = await fetch(
    apiUrl(config, `/api/invites`),
    requestInit(config, {
      method: "POST",
      headers: authHeaders(config, { "Content-Type": "application/json" }),
      body: JSON.stringify(input),
    })
  );
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error ?? `Failed to create invite (${res.status})`);
  }
  return (await res.json()) as CreatedInviteResponse;
}

export async function deleteInvite(config: ConnectionConfig, id: string): Promise<void> {
  const res = await fetch(
    apiUrl(config, `/api/invites/${encodeURIComponent(id)}`),
    requestInit(config, {
      method: "DELETE",
      headers: authHeaders(config),
    })
  );
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) throw new Error(`Failed to cancel invite (${res.status})`);
}

export function resolveOpenUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const t3v2 = /^t3-thread:\/\/v2\/([^/?#]+)\/([^/?#]+)(.*)$/i.exec(trimmed);
  if (t3v2) return `t3code://threads/${t3v2[1]}/${t3v2[2]}${t3v2[3] ?? ""}`;
  const t3v1 = /^t3-thread:\/\/v1\/([^/?#]+)(.*)$/i.exec(trimmed);
  if (t3v1) return `t3code://threads/${t3v1[1]}${t3v1[2] ?? ""}`;
  return trimmed;
}

export function openExternalUrl(rawUrl: string): void {
  const url = resolveOpenUrl(rawUrl);
  if (/^https?:\/\//i.test(url)) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.rel = "noopener noreferrer";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export function formatRelativeTime(timestampMs: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - timestampMs) / 1000));
  if (diffSec < 45) return "now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  return new Date(timestampMs).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
