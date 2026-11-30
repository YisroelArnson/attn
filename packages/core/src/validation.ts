import type { AttnKind, AttnStatus, CreateItemInput, UpdateItemInput } from "./types.js";

const MAX_TEXT_LEN = 280;
const MAX_CONTEXT_LEN = 4000;
const MAX_META_LEN = 80;
const MAX_URL_LEN = 2048;
const MAX_REPLY_LEN = 1000;

const BLOCKED_SCHEMES = new Set(["javascript:", "data:", "vbscript:", "file:"]);
const SCHEME_RE = /^([a-zA-Z][a-zA-Z0-9+.-]*:)/;

export function generateItemId(now = Date.now()): string {
  const ts = now.toString(36).padStart(9, "0");
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const rand = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `itm_${ts}_${rand}`;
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

  if (record.reply !== undefined) {
    const reply = cleanOptionalString(record.reply, "reply", MAX_REPLY_LEN);
    if (!reply.ok) return reply;
    patch.reply = reply.value;
  }

  return { ok: true, value: patch };
}
