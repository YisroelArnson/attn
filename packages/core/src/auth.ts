import type { AttnAgent, AttnAuthConfig, QueueStore } from "./types.js";
import { sha256Hex } from "./validation.js";

export const OWNER_SESSION_COOKIE = "attn_session";

/**
 * Constant-time string equality check that works in all Web-standard runtimes
 * (Cloudflare Workers, Vercel Edge/Node, browsers).
 */
export function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const maxLen = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

export function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed.toLowerCase().startsWith("bearer ")) return null;
  const token = trimmed.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function extractCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const prefix = `${name}=`;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      const value = trimmed.slice(prefix.length).trim();
      return value.length > 0 ? value : null;
    }
  }
  return null;
}

export async function deriveOwnerSessionValue(ownerToken: string): Promise<string> {
  return sha256Hex(`attn-owner-session-v1:${ownerToken}`);
}

export function isAuthConfigured(auth: AttnAuthConfig): boolean {
  return Boolean(auth.ownerToken) || Boolean(auth.allowOpenLocal);
}

export type OwnerAuthResult =
  | { ok: true; mode: "bearer" | "cookie" | "open-local" }
  | { ok: false; reason: "misconfigured" | "unauthorized" };

export async function checkOwnerAuth(
  auth: AttnAuthConfig,
  opts: { authHeader?: string; cookieHeader?: string }
): Promise<OwnerAuthResult> {
  if (!auth.ownerToken) {
    if (auth.allowOpenLocal) return { ok: true, mode: "open-local" };
    return { ok: false, reason: "misconfigured" };
  }

  const bearer = extractBearerToken(opts.authHeader);
  if (bearer && safeEqual(bearer, auth.ownerToken)) {
    return { ok: true, mode: "bearer" };
  }

  const cookieVal = extractCookie(opts.cookieHeader, OWNER_SESSION_COOKIE);
  if (cookieVal) {
    const expected = await deriveOwnerSessionValue(auth.ownerToken);
    if (safeEqual(cookieVal, expected)) {
      return { ok: true, mode: "cookie" };
    }
  }

  return { ok: false, reason: "unauthorized" };
}

export async function resolveBotFromHeader(
  store: QueueStore,
  authHeader: string | undefined
): Promise<{ status: "none" } | { status: "revoked"; agent: AttnAgent } | { status: "active"; agent: AttnAgent }> {
  const bearer = extractBearerToken(authHeader);
  if (!bearer || !bearer.startsWith("attn_bot_")) {
    return { status: "none" };
  }
  const hash = await sha256Hex(bearer);
  const agent = await store.getAgentByTokenHash(hash);
  if (!agent) return { status: "none" };
  if (agent.revokedAt !== null) return { status: "revoked", agent };
  return { status: "active", agent };
}
