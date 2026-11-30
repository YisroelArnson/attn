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

export interface ConnectionConfig {
  baseUrl: string; // empty string = same origin
  ownerToken: string;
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
  const clean: ConnectionConfig = {
    baseUrl: config.baseUrl.trim().replace(/\/+$/, ""),
    ownerToken: config.ownerToken.trim(),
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

export class UnauthorizedError extends Error {
  constructor() {
    super("Unauthorized — enter your owner token in Settings.");
    this.name = "UnauthorizedError";
  }
}

export async function fetchItems(
  config: ConnectionConfig,
  opts: { status: AttnStatus; etag?: string }
): Promise<{ notModified: true } | { notModified: false; items: AttnItem[]; etag: string | null }> {
  const headers = authHeaders(config, opts.etag ? { "If-None-Match": opts.etag } : undefined);
  const res = await fetch(apiUrl(config, `/api/items?status=${opts.status}&limit=100`), { headers });
  if (res.status === 304) {
    return { notModified: true };
  }
  if (res.status === 401) {
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    throw new Error(`Failed to fetch items (${res.status})`);
  }
  const data = (await res.json()) as { items: AttnItem[] };
  return {
    notModified: false,
    items: data.items,
    etag: res.headers.get("ETag"),
  };
}

export async function patchItem(
  config: ConnectionConfig,
  id: string,
  patch: { status?: AttnStatus; seenAt?: number | null; reply?: string | null }
): Promise<AttnItem> {
  const res = await fetch(apiUrl(config, `/api/items/${encodeURIComponent(id)}`), {
    method: "PATCH",
    headers: authHeaders(config, { "Content-Type": "application/json" }),
    body: JSON.stringify(patch),
  });
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) throw new Error(`Failed to update item (${res.status})`);
  const data = (await res.json()) as { item: AttnItem };
  return data.item;
}

export async function deleteItem(config: ConnectionConfig, id: string): Promise<void> {
  const res = await fetch(apiUrl(config, `/api/items/${encodeURIComponent(id)}`), {
    method: "DELETE",
    headers: authHeaders(config),
  });
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) throw new Error(`Failed to delete item (${res.status})`);
}

export async function sendTestItem(config: ConnectionConfig, text: string, context: string): Promise<AttnItem> {
  const res = await fetch(apiUrl(config, `/api/items`), {
    method: "POST",
    headers: authHeaders(config, { "Content-Type": "application/json" }),
    body: JSON.stringify({
      text,
      context,
      kind: "update",
      source: "attn-web",
      project: "test",
      url: window.location.origin,
    }),
  });
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) throw new Error(`Failed to send item (${res.status})`);
  const data = (await res.json()) as { item: AttnItem };
  return data.item;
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
