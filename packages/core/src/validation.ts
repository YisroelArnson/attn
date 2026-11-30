import type {
  AgentRole,
  AttnKind,
  AttnStatus,
  CreateItemInput,
  UpdateAgentInput,
  UpdateItemInput,
} from "./types.js";

const MAX_TEXT_LEN = 280;
const MAX_CONTEXT_LEN = 4000;
const MAX_META_LEN = 80;
const MAX_URL_LEN = 2048;
const MAX_REPLY_LEN = 1000;

const BLOCKED_SCHEMES = new Set(["javascript:", "data:", "vbscript:", "file:"]);
const SCHEME_RE = /^([a-zA-Z][a-zA-Z0-9+.-]*:)/;
const VALID_ROLES = new Set<AgentRole>(["write", "read_own", "read_all", "admin"]);

function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function generateItemId(now = Date.now()): string {
  const ts = now.toString(36).padStart(9, "0");
  return `itm_${ts}_${randomHex(6)}`;
}

export function generateAgentId(now = Date.now()): string {
  const ts = now.toString(36).padStart(9, "0");
  return `agt_${ts}_${randomHex(4)}`;
}

export function generateInviteId(now = Date.now()): string {
  const ts = now.toString(36).padStart(9, "0");
  return `inv_${ts}_${randomHex(4)}`;
}

export function generateBotToken(): string {
  return `attn_bot_${randomHex(24)}`;
}

export function generateInviteCode(): string {
  return `inv_${randomHex(18)}`;
}

export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function normalizeAgentUrl(url: string): string {
  // Rewrite T3 Code's internal markdown thread links into the real OS scheme (t3code://)
  const t3v2 = /^t3-thread:\/\/v2\/([^/?#]+)\/([^/?#]+)(.*)$/i.exec(url);
  if (t3v2) {
    return `t3code://threads/${t3v2[1]}/${t3v2[2]}${t3v2[3] ?? ""}`;
  }
  const t3v1 = /^t3-thread:\/\/v1\/([^/?#]+)(.*)$/i.exec(url);
  if (t3v1) {
    return `t3code://threads/${t3v1[1]}${t3v1[2] ?? ""}`;
  }
  return url;
}

export function sanitizeUrl(raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === "") {
    return { ok: true, value: null };
  }
  if (typeof raw !== "string") {
    return { ok: false, error: "url must be a string" };
  }
  const trimmed = normalizeAgentUrl(raw.trim());
  if (!trimmed) return { ok: true, value: null };
  if (trimmed.length > MAX_URL_LEN) {
    return { ok: false, error: `url exceeds ${MAX_URL_LEN} characters` };
  }
  const match = SCHEME_RE.exec(trimmed);
  if (!match) {
    return { ok: false, error: "url must include a valid scheme (e.g. https://, t3code://, claude://)" };
  }
  const scheme = match[1]!.toLowerCase();
  if (BLOCKED_SCHEMES.has(scheme)) {
    return { ok: false, error: `url scheme ${scheme} is not allowed` };
  }
  return { ok: true, value: trimmed };
}

function cleanOptionalString(
  raw: unknown,
  field: string,
  maxLen: number
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, error: `${field} must be a string` };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  if (trimmed.length > maxLen) {
    return { ok: false, error: `${field} exceeds ${maxLen} characters` };
  }
  return { ok: true, value: trimmed };
}

export function validateCreateInput(
  body: unknown
): { ok: true; value: Required<Pick<CreateItemInput, "text" | "kind">> & Omit<CreateItemInput, "text" | "kind"> } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Request body must be a JSON object" };
  }
  const record = body as Record<string, unknown>;

  if (typeof record.text !== "string" || !record.text.trim()) {
    return { ok: false, error: "text is required and must be a non-empty string" };
  }
  const text = record.text.trim();
  if (text.length > MAX_TEXT_LEN) {
    return { ok: false, error: `text exceeds ${MAX_TEXT_LEN} characters` };
  }

  let kind: AttnKind = "update";
  if (record.kind !== undefined && record.kind !== null && record.kind !== "") {
    if (record.kind !== "update" && record.kind !== "question") {
      return { ok: false, error: "kind must be 'update' or 'question'" };
    }
    kind = record.kind;
  }

  const context = cleanOptionalString(record.context, "context", MAX_CONTEXT_LEN);
  if (!context.ok) return context;

  const source = cleanOptionalString(record.source, "source", MAX_META_LEN);
  if (!source.ok) return source;

  const project = cleanOptionalString(record.project, "project", MAX_META_LEN);
  if (!project.ok) return project;

  const agentId = cleanOptionalString(record.agentId, "agentId", MAX_META_LEN);
  if (!agentId.ok) return agentId;

  const url = sanitizeUrl(record.url);
  if (!url.ok) return url;

  return {
    ok: true,
    value: {
      text,
      kind,
      context: context.value,
      source: source.value,
      project: project.value,
      agentId: agentId.value,
      url: url.value,
    },
  };
}

export function validateUpdateInput(
  body: unknown
): { ok: true; value: UpdateItemInput } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Request body must be a JSON object" };
  }
  const record = body as Record<string, unknown>;
  const patch: UpdateItemInput = {};

  if (record.status !== undefined) {
    if (record.status !== "open" && record.status !== "done") {
      return { ok: false, error: "status must be 'open' or 'done'" };
    }
    patch.status = record.status as AttnStatus;
  }

  if (record.seenAt !== undefined) {
    if (record.seenAt !== null && (typeof record.seenAt !== "number" || !Number.isFinite(record.seenAt))) {
      return { ok: false, error: "seenAt must be a unix ms number or null" };
    }
    patch.seenAt = record.seenAt as number | null;
  }

  if (record.snoozedUntil !== undefined) {
    if (
      record.snoozedUntil !== null &&
      (typeof record.snoozedUntil !== "number" || !Number.isFinite(record.snoozedUntil))
    ) {
      return { ok: false, error: "snoozedUntil must be a unix ms number or null" };
    }
    patch.snoozedUntil = record.snoozedUntil as number | null;
  }

  if (record.pinnedAt !== undefined) {
    if (record.pinnedAt !== null && (typeof record.pinnedAt !== "number" || !Number.isFinite(record.pinnedAt))) {
      return { ok: false, error: "pinnedAt must be a unix ms number or null" };
    }
    patch.pinnedAt = record.pinnedAt as number | null;
  }

  if (record.reply !== undefined) {
    const reply = cleanOptionalString(record.reply, "reply", MAX_REPLY_LEN);
    if (!reply.ok) return reply;
    patch.reply = reply.value;
  }

  return { ok: true, value: patch };
}

export function validateCreateInviteInput(
  body: unknown
): { ok: true; value: { name: string; role: AgentRole; project: string | null; ttlMinutes: number } } | { ok: false; error: string } {
  const record =
    body === undefined || body === null
      ? {}
      : typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : null;
  if (!record) {
    return { ok: false, error: "Request body must be a JSON object" };
  }

  let name = "";
  if (record.name !== undefined && record.name !== null) {
    if (typeof record.name !== "string") {
      return { ok: false, error: "name must be a string" };
    }
    name = record.name.trim();
    if (name.length > MAX_META_LEN) {
      return { ok: false, error: `name exceeds ${MAX_META_LEN} characters` };
    }
  }

  // Default to "read_own" (Standard: post + read its own items)
  const rawRole = (record.role ?? "read_own") as string;
  if (!VALID_ROLES.has(rawRole as AgentRole)) {
    return { ok: false, error: "role must be 'write', 'read_own', 'read_all', or 'admin'" };
  }

  const project = cleanOptionalString(record.project, "project", MAX_META_LEN);
  if (!project.ok) return project;

  let ttlMinutes = 15;
  if (record.ttlMinutes !== undefined && record.ttlMinutes !== null) {
    const n = Number(record.ttlMinutes);
    if (!Number.isFinite(n) || n < 1 || n > 1440) {
      return { ok: false, error: "ttlMinutes must be between 1 and 1440" };
    }
    ttlMinutes = Math.round(n);
  }

  return {
    ok: true,
    value: {
      name,
      role: rawRole as AgentRole,
      project: project.value,
      ttlMinutes,
    },
  };
}

export function validateClaimInviteInput(
  body: unknown
): { ok: true; value: { name: string | null } } | { ok: false; error: string } {
  if (body === undefined || body === null) return { ok: true, value: { name: null } };
  if (typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Request body must be a JSON object" };
  }
  const record = body as Record<string, unknown>;
  const name = cleanOptionalString(record.name, "name", MAX_META_LEN);
  if (!name.ok) return name;
  return { ok: true, value: { name: name.value } };
}

export function validateUpdateAgentInput(
  body: unknown,
  nowMs: number
): { ok: true; value: UpdateAgentInput } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Request body must be a JSON object" };
  }
  const record = body as Record<string, unknown>;
  const patch: UpdateAgentInput = {};

  if (record.name !== undefined) {
    if (typeof record.name !== "string" || !record.name.trim() || record.name.trim().length > MAX_META_LEN) {
      return { ok: false, error: `name must be a non-empty string up to ${MAX_META_LEN} characters` };
    }
    patch.name = record.name.trim();
  }

  if (record.role !== undefined) {
    if (typeof record.role !== "string" || !VALID_ROLES.has(record.role as AgentRole)) {
      return { ok: false, error: "role must be 'write', 'read_own', 'read_all', or 'admin'" };
    }
    patch.role = record.role as AgentRole;
  }

  if (record.project !== undefined) {
    const project = cleanOptionalString(record.project, "project", MAX_META_LEN);
    if (!project.ok) return project;
    patch.project = project.value;
  }

  if (record.revoked !== undefined) {
    if (typeof record.revoked !== "boolean") {
      return { ok: false, error: "revoked must be a boolean" };
    }
    patch.revokedAt = record.revoked ? nowMs : null;
  }

  return { ok: true, value: patch };
}
