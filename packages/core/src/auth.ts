import type { AttnAgent, AttnAuthConfig, QueueStore } from "./types.js";
import { sha256Hex } from "./validation.js";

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

export function isOwnerAuthorized(auth: AttnAuthConfig, authHeader: string | undefined): boolean {
  if (!auth.ownerToken) return true;
  const bearer = extractBearerToken(authHeader);
  if (!bearer) return false;
  return safeEqual(bearer, auth.ownerToken);
}

export function isStaticWriteAuthorized(
  auth: AttnAuthConfig,
  opts: { authHeader?: string; writeKeyHeader?: string; pathWriteKey?: string }
): boolean {
  if (!auth.writeKey) return true;

  const candidates = [
    opts.pathWriteKey,
    opts.writeKeyHeader,
    extractBearerToken(opts.authHeader),
  ].filter((c): c is string => typeof c === "string" && c.length > 0);

  for (const candidate of candidates) {
    if (safeEqual(candidate, auth.writeKey)) return true;
    if (auth.ownerToken && safeEqual(candidate, auth.ownerToken)) return true;
  }
  return false;
}

export function isStaticAgentReadAuthorized(auth: AttnAuthConfig, authHeader: string | undefined): boolean {
  const bearer = extractBearerToken(authHeader);
  if (!bearer) return false;
  if (auth.ownerToken && safeEqual(bearer, auth.ownerToken)) return true;
  if (auth.agentReadToken && safeEqual(bearer, auth.agentReadToken)) return true;
  return false;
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
