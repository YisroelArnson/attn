import { Hono } from "hono";
import { cors } from "hono/cors";
import {
  OWNER_SESSION_COOKIE,
  checkOwnerAuth,
  deriveOwnerSessionValue,
  isAuthConfigured,
  resolveBotFromHeader,
  safeEqual,
} from "./auth.js";
import type {
  AgentRole,
  AttnAgent,
  AttnAuthConfig,
  AttnInvite,
  AttnItem,
  AttnKind,
  AttnStatus,
  PublicAttnAgent,
  PublicAttnInvite,
  QueueStore,
} from "./types.js";
import {
  generateAgentId,
  generateBotToken,
  generateInviteCode,
  generateInviteId,
  generateItemId,
  sha256Hex,
  validateClaimInviteInput,
  validateCreateInput,
  validateCreateInviteInput,
  validateUpdateAgentInput,
  validateUpdateInput,
} from "./validation.js";

export interface CreateAttnAppOptions {
  store: QueueStore;
  auth?: AttnAuthConfig;
  now?: () => number;
}

function toPublicAgent(agent: AttnAgent): PublicAttnAgent {
  const { tokenHash: _hidden, ...rest } = agent;
  return rest;
}

function toPublicInvite(invite: AttnInvite): PublicAttnInvite {
  const { codeHash: _hidden, ...rest } = invite;
  return rest;
}

const ROLE_LABELS: Record<AgentRole, string> = {
  write: "Post only",
  read_own: "Standard (post + read own items)",
  read_all: "Post + read entire queue",
  admin: "Full (post, read all, archive/snooze)",
};

function buildPreviewMarkdown(opts: {
  baseUrl: string;
  claimUrl: string;
  invite: PublicAttnInvite;
}): string {
  const { claimUrl, invite } = opts;
  const remainingMin = Math.max(1, Math.round((invite.expiresAt - Date.now()) / 60_000));
  return [
    `# attn — Claim Your Agent Token`,
    ``,
    `This link is a **read-only preview** — loading it with \`GET\` does **not** burn the invite.`,
    ``,
    `- **Access level:** \`${invite.role}\` — ${ROLE_LABELS[invite.role]}`,
    `- **Expires in:** ~${remainingMin} minutes (single-use once claimed)`,
    ``,
    `## How to claim`,
    ``,
    `Send a \`POST\` request to \`${claimUrl}\` with a short name identifying yourself:`,
    ``,
    "```bash",
    `curl -sS -X POST "${claimUrl}" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '{"name":"claude-code on MacBook"}'`,
    "```",
    ``,
    `The \`POST\` response burns this invite, returns your personal \`attn_bot_...\` bearer token, and prints your exact API endpoints and skill setup commands.`,
    `Pass \`?format=json\` or \`Accept: application/json\` if you prefer structured JSON.`,
    ``,
  ].join("\n");
}

function buildClaimMarkdown(opts: {
  baseUrl: string;
  agent: PublicAttnAgent;
  token: string;
}): string {
  const { baseUrl, agent, token } = opts;
  const canReadOwn = agent.role === "read_own";
  const canReadAll = agent.role === "read_all" || agent.role === "admin";
  const canAdmin = agent.role === "admin";

  const lines: string[] = [
    `# attn — Credentials Claimed (${agent.name})`,
    ``,
    `> **IMPORTANT — PERSIST THIS NOW:** This one-time invite is now **burned** and cannot be claimed again. Save your token and install/save the \`attn\` skill (or store this in your persistent memory) before continuing.`,
    ``,
    `- **Agent name:** \`${agent.name}\``,
    `- **Agent ID:** \`${agent.id}\``,
    `- **Access level:** \`${agent.role}\` — ${ROLE_LABELS[agent.role]}`,
    `- **Base URL:** \`${baseUrl}\``,
    `- **Bearer Token:** \`${token}\``,
    ``,
    `---`,
    ``,
    `## 1. Save as a Persistent Skill & Store Credentials`,
    ``,
    `### Option A: Local coding agents (Claude Code, Codex, Gemini, Cursor)`,
    `Save your credentials to \`~/.config/attn/\` (never commit tokens to git) and install the \`attn\` skill:`,
    ``,
    "```bash",
    `mkdir -p ~/.config/attn ~/.local/bin && chmod 700 ~/.config/attn`,
    `printf '%s' "${baseUrl}/api/items" > ~/.config/attn/url`,
    `printf '%s' "${token}" > ~/.config/attn/token`,
    `chmod 600 ~/.config/attn/url ~/.config/attn/token`,
    `npx -y skills add YisroelArnson/attn -g -a claude-code -a codex -a gemini-cli -a cursor -y`,
    `ln -sf ~/.agents/skills/attn/scripts/attn-send.sh ~/.local/bin/attn-send`,
    "```",
    ``,
    `### Option B: Agents with a custom skills directory (e.g. Grokbot / OpenClaw / VPS without \`npx\`)`,
    `1. Save your credentials securely (e.g. \`~/.config/attn/url\` and \`~/.config/attn/token\` with \`chmod 600\`, or your agent's secret/memory store).`,
    `2. Save \`attn/SKILL.md\` in your skills directory (or fetch \`https://raw.githubusercontent.com/YisroelArnson/attn/main/skills/attn/SKILL.md\`) with the API rules below.`,
    ``,
    `### Option C: Memory-only bots (no filesystem)`,
    `Store the **Base URL**, **Bearer Token**, **Access level**, and the endpoint rules below into your persistent memory right now so you can reach the user's \`attn\` queue across future sessions.`,
    ``,
    `---`,
    ``,
    `## 2. Post an Update or Question (\`POST ${baseUrl}/api/items\`)`,
    ``,
    `Send a message when you finish a meaningful milestone, hit a blocker, or need a quick human decision (don't spam minor tool steps):`,
    ``,
    "```bash",
    `curl -sS -X POST "${baseUrl}/api/items" \\`,
    `  -H "Authorization: Bearer ${token}" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '{"text":"Short scannable headline (<= 90 chars)","context":"• What changed\\n• Current status\\n• Next step or decision needed","kind":"update","source":"${agent.name}","project":"general","url":"https://..."}'`,
    "```",
    ``,
    `- \`kind\`: \`"update"\` (default) or \`"question"\``,
    `- \`text\` *(required)*: concise headline with no filler greetings`,
    `- \`context\`: 2–5 short bullet points shown on long-press / Space preview`,
    `- \`url\`: prefer an \`https://\` Universal Link (GitHub PR, \`https://claude.ai/...\`, \`https://chatgpt.com/codex/...\`, \`https://grok.com/...\`) or OS scheme (\`t3code://threads/<env>/<threadId>\`)`,
  ];

  if (canReadOwn) {
    lines.push(
      ``,
      `## 3. Read Back Your Own Items (\`GET ${baseUrl}/api/agent/items\`)`,
      ``,
      `Your token is scoped to read **only items created by \`${agent.name}\`** (\`${agent.id}\`):`,
      ``,
      "```bash",
      `curl -sS "${baseUrl}/api/agent/items?status=open" \\`,
      `  -H "Authorization: Bearer ${token}"`,
      "```"
    );
  } else if (canReadAll) {
    lines.push(
      ``,
      `## 3. Read the Attention Queue (\`GET ${baseUrl}/api/items\`)`,
      ``,
      "```bash",
      `curl -sS "${baseUrl}/api/items?status=open" \\`,
      `  -H "Authorization: Bearer ${token}"`,
      "```",
      ``,
      `Supports \`?status=open|done|all\`, \`?kind=update|question\`, and \`?project=<name>\`.`
    );
  }

  if (canAdmin) {
    lines.push(
      ``,
      `## 4. Archive / Snooze / Pin Items (\`PATCH ${baseUrl}/api/items/<id>\`)`,
      ``,
      "```bash",
      `curl -sS -X PATCH "${baseUrl}/api/items/<id>" \\`,
      `  -H "Authorization: Bearer ${token}" \\`,
      `  -H "Content-Type: application/json" \\`,
      `  -d '{"status":"done"}'`,
      "```"
    );
  }

  lines.push(
    ``,
    `---`,
    ``,
    `After saving your credentials and skill, send one quick confirmation ping to \`POST ${baseUrl}/api/items\` so the user sees \`${agent.name}\` connected in their app. Access can be renamed, adjusted, or revoked anytime from **attn**.`
  );

  return lines.join("\n") + "\n";
}

function cookieHeaderAttrs(reqUrl: URL, maxAgeSec: number): string {
  const parts = [
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${maxAgeSec}`,
  ];
  if (reqUrl.protocol === "https:") {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function createAttnApp(options: CreateAttnAppOptions) {
  const { store, auth = {}, now = () => Date.now() } = options;
  const app = new Hono();

  app.use(
    "/api/*",
    cors({
      origin: "*",
      allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization", "If-None-Match"],
      exposeHeaders: ["ETag"],
      maxAge: 86400,
    })
  );

  async function requireOwner(c: any): Promise<Response | null> {
    const res = await checkOwnerAuth(auth, {
      authHeader: c.req.header("Authorization"),
      cookieHeader: c.req.header("Cookie"),
    });
    if (res.ok) return null;
    if (res.reason === "misconfigured") {
      return c.json({ error: "Server auth is not configured: set ATTN_OWNER_TOKEN." }, 503);
    }
    return c.json({ error: "Unauthorized" }, 401);
  }

  app.get("/api/health", (c) => {
    return c.json({
      ok: true,
      name: "attn",
      auth: {
        configured: isAuthConfigured(auth),
        ownerProtected: Boolean(auth.ownerToken),
        allowOpenLocal: Boolean(auth.allowOpenLocal),
      },
    });
  });

  // =========================================================================
  // Owner Web Session (HttpOnly Cookie — never stores master key in localStorage)
  // =========================================================================

  app.get("/api/session", async (c) => {
    const res = await checkOwnerAuth(auth, {
      authHeader: c.req.header("Authorization"),
      cookieHeader: c.req.header("Cookie"),
    });
    c.header("Cache-Control", "no-store");
    if (!res.ok) {
      return c.json({
        authenticated: false,
        mode: "none",
        configured: res.reason !== "misconfigured",
      });
    }
    return c.json({
      authenticated: true,
      mode: res.mode,
      configured: true,
    });
  });

  app.post("/api/session", async (c) => {
    if (!auth.ownerToken) {
      if (auth.allowOpenLocal) {
        return c.json({ ok: true, mode: "open-local" });
      }
      return c.json({ error: "Server auth is not configured: set ATTN_OWNER_TOKEN." }, 503);
    }

    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

    const token =
      body && typeof body === "object" && typeof (body as Record<string, unknown>).token === "string"
        ? ((body as Record<string, unknown>).token as string).trim()
        : "";
    if (!token || !safeEqual(token, auth.ownerToken)) {
      return c.json({ error: "Invalid owner token" }, 401);
    }

    const sessionVal = await deriveOwnerSessionValue(auth.ownerToken);
    const reqUrl = new URL(c.req.url);
    c.header(
      "Set-Cookie",
      `${OWNER_SESSION_COOKIE}=${sessionVal}; ${cookieHeaderAttrs(reqUrl, 60 * 60 * 24 * 30)}`
    );
    c.header("Cache-Control", "no-store");
    return c.json({ ok: true, mode: "cookie" });
  });

  app.delete("/api/session", (c) => {
    const reqUrl = new URL(c.req.url);
    c.header(
      "Set-Cookie",
      `${OWNER_SESSION_COOKIE}=; ${cookieHeaderAttrs(reqUrl, 0)}`
    );
    c.header("Cache-Control", "no-store");
    return c.json({ ok: true });
  });

  // =========================================================================
  // Queue Item Ingest & Read/Write
  // =========================================================================

  app.post("/api/items", async (c) => {
    const authHeader = c.req.header("Authorization");
    const botRes = await resolveBotFromHeader(store, authHeader);
    if (botRes.status === "revoked") {
      return c.json({ error: "Agent token has been revoked" }, 403);
    }

    let authedBot: AttnAgent | null = null;
    if (botRes.status === "active") {
      authedBot = botRes.agent;
    } else {
      const ownerRes = await checkOwnerAuth(auth, {
        authHeader,
        cookieHeader: c.req.header("Cookie"),
      });
      if (!ownerRes.ok) {
        if (ownerRes.reason === "misconfigured") {
          return c.json({ error: "Server auth is not configured: set ATTN_OWNER_TOKEN." }, 503);
        }
        return c.json({ error: "Unauthorized" }, 401);
      }
    }

    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

    const parsed = validateCreateInput(body);
    if (!parsed.ok) {
      return c.json({ error: parsed.error }, 400);
    }

    const ts = now();
    const item: AttnItem = {
      id: generateItemId(ts),
      text: parsed.value.text,
      context: parsed.value.context ?? null,
      kind: parsed.value.kind,
      source: parsed.value.source ?? authedBot?.name ?? null,
      project: parsed.value.project ?? authedBot?.project ?? null,
      url: parsed.value.url ?? null,
      agentId: authedBot ? authedBot.id : parsed.value.agentId ?? null,
      status: "open",
      reply: null,
      seenAt: null,
      snoozedUntil: null,
      pinnedAt: null,
      createdAt: ts,
      updatedAt: ts,
    };

    const created = await store.create(item);
    if (authedBot) {
      void store.touchAgentLastUsed(authedBot.id, ts).catch(() => {});
    }
    return c.json({ ok: true, id: created.id, item: created }, 201);
  });

  // Scoped agent read-back (per-agent token or owner)
  app.get("/api/agent/items", async (c) => {
    const authHeader = c.req.header("Authorization");
    const statusParam = c.req.query("status");
    const status: AttnStatus | "all" =
      statusParam === "done" || statusParam === "all" || statusParam === "open" ? statusParam : "all";
    const limitParam = Number(c.req.query("limit") ?? 50);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 100) : 50;

    const botRes = await resolveBotFromHeader(store, authHeader);
    if (botRes.status === "revoked") {
      return c.json({ error: "Agent token has been revoked" }, 403);
    }
    if (botRes.status === "active") {
      const bot = botRes.agent;
      void store.touchAgentLastUsed(bot.id, now()).catch(() => {});
      if (bot.role === "write") {
        return c.json({ error: "Forbidden: this agent only has post-only permission" }, 403);
      }
      if (bot.role === "read_own") {
        const items = await store.list({ status, agentId: bot.id, limit });
        return c.json({ items });
      }
      const project = c.req.query("project")?.trim() || undefined;
      const agentId = c.req.query("agentId")?.trim() || undefined;
      const items = await store.list({ status, project, agentId, limit });
      return c.json({ items });
    }

    const denied = await requireOwner(c);
    if (denied) return denied;

    const project = c.req.query("project")?.trim() || undefined;
    const agentId = c.req.query("agentId")?.trim() || undefined;
    const items = await store.list({ status, project, agentId, limit });
    return c.json({ items });
  });

  // Queue list (owner OR agents with read_own / read_all / admin)
  app.get("/api/items", async (c) => {
    const authHeader = c.req.header("Authorization");
    const statusParam = c.req.query("status");
    const status: AttnStatus | "all" =
      statusParam === "done" || statusParam === "all" || statusParam === "open" ? statusParam : "open";
    const kindParam = c.req.query("kind");
    const kind: AttnKind | undefined =
      kindParam === "update" || kindParam === "question" ? kindParam : undefined;
    const project = c.req.query("project")?.trim() || undefined;
    const limitParam = Number(c.req.query("limit") ?? 100);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 100;

    let forcedAgentId: string | undefined;
    const botRes = await resolveBotFromHeader(store, authHeader);
    if (botRes.status === "revoked") {
      return c.json({ error: "Agent token has been revoked" }, 403);
    }
    if (botRes.status === "active") {
      const bot = botRes.agent;
      void store.touchAgentLastUsed(bot.id, now()).catch(() => {});
      if (bot.role === "write") {
        return c.json({ error: "Forbidden: this agent only has post-only permission" }, 403);
      }
      if (bot.role === "read_own") {
        forcedAgentId = bot.id;
      }
    } else {
      const denied = await requireOwner(c);
      if (denied) return denied;
    }

    const version = await store.getVersion();
    const etag = `"${version}:${status}:${kind ?? ""}:${project ?? ""}:${forcedAgentId ?? ""}:${limit}"`;
    const ifNoneMatch = c.req.header("If-None-Match");

    c.header("ETag", etag);
    c.header("Cache-Control", "no-cache");

    if (ifNoneMatch && ifNoneMatch === etag) {
      return c.body(null, 304);
    }

    const items = await store.list({ status, kind, project, agentId: forcedAgentId, limit });
    return c.json({ items, version });
  });

  app.get("/api/items/:id", async (c) => {
    const authHeader = c.req.header("Authorization");
    const botRes = await resolveBotFromHeader(store, authHeader);
    if (botRes.status === "revoked") {
      return c.json({ error: "Agent token has been revoked" }, 403);
    }
    const item = await store.get(c.req.param("id"));
    if (botRes.status === "active") {
      const bot = botRes.agent;
      void store.touchAgentLastUsed(bot.id, now()).catch(() => {});
      if (bot.role === "write") {
        return c.json({ error: "Forbidden" }, 403);
      }
      if (!item) return c.json({ error: "Not found" }, 404);
      if (bot.role === "read_own" && item.agentId !== bot.id) {
        return c.json({ error: "Forbidden" }, 403);
      }
      return c.json({ item });
    }
    const denied = await requireOwner(c);
    if (denied) return denied;
    if (!item) return c.json({ error: "Not found" }, 404);
    return c.json({ item });
  });

  app.patch("/api/items/:id", async (c) => {
    const authHeader = c.req.header("Authorization");
    const botRes = await resolveBotFromHeader(store, authHeader);
    if (botRes.status === "revoked") {
      return c.json({ error: "Agent token has been revoked" }, 403);
    }
    if (botRes.status === "active") {
      if (botRes.agent.role !== "admin") {
        return c.json({ error: "Forbidden: requires full access" }, 403);
      }
      void store.touchAgentLastUsed(botRes.agent.id, now()).catch(() => {});
    } else {
      const denied = await requireOwner(c);
      if (denied) return denied;
    }

    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }
    const parsed = validateUpdateInput(body);
    if (!parsed.ok) {
      return c.json({ error: parsed.error }, 400);
    }
    const updated = await store.update(c.req.param("id"), parsed.value, now());
    if (!updated) return c.json({ error: "Not found" }, 404);
    return c.json({ ok: true, item: updated });
  });

  app.delete("/api/items/:id", async (c) => {
    const denied = await requireOwner(c);
    if (denied) return denied;
    const deleted = await store.delete(c.req.param("id"));
    if (!deleted) return c.json({ error: "Not found" }, 404);
    return c.json({ ok: true });
  });

  app.post("/api/items/mark-all-done", async (c) => {
    const denied = await requireOwner(c);
    if (denied) return denied;
    const count = await store.markAllDone(now());
    return c.json({ ok: true, count });
  });

  // =========================================================================
  // One-Time Invite Links & Connected Agent Management
  // =========================================================================

  app.post("/api/invites", async (c) => {
    const denied = await requireOwner(c);
    if (denied) return denied;

    let body: unknown = {};
    const contentLength = c.req.header("Content-Length");
    if (contentLength !== "0") {
      const text = await c.req.text();
      if (text.trim().length > 0) {
        try {
          body = JSON.parse(text);
        } catch {
          return c.json({ error: "Invalid JSON body" }, 400);
        }
      }
    }

    const parsed = validateCreateInviteInput(body);
    if (!parsed.ok) {
      return c.json({ error: parsed.error }, 400);
    }

    const ts = now();
    const rawCode = generateInviteCode();
    const codeHash = await sha256Hex(rawCode);
    const invite: AttnInvite = {
      id: generateInviteId(ts),
      codeHash,
      name: parsed.value.name,
      role: parsed.value.role,
      project: parsed.value.project,
      expiresAt: ts + parsed.value.ttlMinutes * 60_000,
      claimedAt: null,
      agentId: null,
      createdAt: ts,
    };

    const created = await store.createInvite(invite);
    const reqUrl = new URL(c.req.url);
    const baseUrl = `${reqUrl.protocol}//${reqUrl.host}`;
    const claimUrl = `${baseUrl}/api/claim/${rawCode}`;

    const setupPrompt = [
      `Connect yourself to my attn queue so you can send me status updates and questions.`,
      `1. Claim this one-time invite by sending a POST request to ${claimUrl} with JSON body {"name": "<a short name for yourself, e.g. claude-code on MacBook or grokbot>"}. (If you only read links first, GET ${claimUrl} shows safe instructions without burning the invite.)`,
      `2. The POST response returns your bearer token and setup instructions. Save your token and the attn skill so you keep them across sessions, then post a short confirmation to the queue.`,
    ].join("\n");

    return c.json(
      {
        ok: true,
        invite: toPublicInvite(created),
        claimUrl,
        setupPrompt,
        botPrompt: setupPrompt,
        localAgentPrompt: setupPrompt,
      },
      201
    );
  });

  app.get("/api/invites", async (c) => {
    const denied = await requireOwner(c);
    if (denied) return denied;
    const invites = await store.listActiveInvites(now());
    return c.json({ invites: invites.map(toPublicInvite) });
  });

  app.delete("/api/invites/:id", async (c) => {
    const denied = await requireOwner(c);
    if (denied) return denied;
    const deleted = await store.deleteInvite(c.req.param("id"));
    if (!deleted) return c.json({ error: "Not found" }, 404);
    return c.json({ ok: true });
  });

  // Read-only preview: safe for chat/Slack/browser link unfurlers — never burns the invite!
  app.get("/api/claim/:code", async (c) => {
    const rawCode = c.req.param("code")?.trim();
    if (!rawCode) {
      return c.text("Invalid invite link.", 400);
    }

    const codeHash = await sha256Hex(rawCode);
    const invite = await store.getInviteByCodeHash(codeHash);
    if (!invite || invite.claimedAt !== null || invite.expiresAt <= now()) {
      return c.json(
        { error: "This invite link is invalid, expired, or has already been claimed." },
        410
      );
    }

    const reqUrl = new URL(c.req.url);
    const baseUrl = `${reqUrl.protocol}//${reqUrl.host}`;
    const claimUrl = `${baseUrl}/api/claim/${rawCode}`;
    const publicInvite = toPublicInvite(invite);
    const markdown = buildPreviewMarkdown({ baseUrl, claimUrl, invite: publicInvite });

    c.header("Cache-Control", "no-store");
    const wantsJson =
      c.req.query("format") === "json" ||
      (c.req.header("Accept") ?? "").includes("application/json");
    if (wantsJson) {
      return c.json({
        ok: true,
        claimed: false,
        claimMethod: "POST",
        claimUrl,
        invite: publicInvite,
        instructions: markdown,
      });
    }
    return c.text(markdown, 200, { "Content-Type": "text/markdown; charset=utf-8" });
  });

  // Atomic claim: burns the invite, registers the agent's self-chosen name, and returns its token once.
  app.post("/api/claim/:code", async (c) => {
    const rawCode = c.req.param("code")?.trim();
    if (!rawCode) {
      return c.text("Invalid invite link.", 400);
    }

    let body: unknown = {};
    const rawText = await c.req.text();
    if (rawText.trim().length > 0) {
      try {
        body = JSON.parse(rawText);
      } catch {
        return c.json({ error: "Invalid JSON body" }, 400);
      }
    }

    const parsed = validateClaimInviteInput(body);
    if (!parsed.ok) {
      return c.json({ error: parsed.error }, 400);
    }

    const ts = now();
    const codeHash = await sha256Hex(rawCode);
    const rawToken = generateBotToken();
    const tokenHash = await sha256Hex(rawToken);

    const placeholderAgent: AttnAgent = {
      id: generateAgentId(ts),
      name: parsed.value.name ?? "",
      role: "read_own",
      project: null,
      tokenHash,
      tokenPrefix: rawToken.slice(0, 14),
      revokedAt: null,
      lastUsedAt: null,
      createdAt: ts,
      updatedAt: ts,
    };

    const result = await store.claimInviteByCodeHash(codeHash, placeholderAgent, ts);
    if (!result) {
      return c.json(
        { error: "This invite link is invalid, expired, or has already been claimed." },
        410
      );
    }

    const reqUrl = new URL(c.req.url);
    const baseUrl = `${reqUrl.protocol}//${reqUrl.host}`;
    const publicAgent = toPublicAgent(result.agent);
    const markdown = buildClaimMarkdown({ baseUrl, agent: publicAgent, token: rawToken });

    c.header("Cache-Control", "no-store");

    const wantsJson =
      c.req.query("format") === "json" ||
      (c.req.header("Accept") ?? "").includes("application/json");
    if (wantsJson) {
      return c.json({
        ok: true,
        agent: publicAgent,
        token: rawToken,
        baseUrl,
        endpoints: {
          post: `${baseUrl}/api/items`,
          readOwn: `${baseUrl}/api/agent/items`,
          readAll: `${baseUrl}/api/items`,
        },
        instructions: markdown,
      });
    }

    return c.text(markdown, 200, { "Content-Type": "text/markdown; charset=utf-8" });
  });

  // Connected Agents management (owner only)
  app.get("/api/agents", async (c) => {
    const denied = await requireOwner(c);
    if (denied) return denied;
    const agents = await store.listAgents();
    return c.json({ agents: agents.map(toPublicAgent) });
  });

  app.patch("/api/agents/:id", async (c) => {
    const denied = await requireOwner(c);
    if (denied) return denied;
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }
    const ts = now();
    const parsed = validateUpdateAgentInput(body, ts);
    if (!parsed.ok) {
      return c.json({ error: parsed.error }, 400);
    }
    const updated = await store.updateAgent(c.req.param("id"), parsed.value, ts);
    if (!updated) return c.json({ error: "Not found" }, 404);
    return c.json({ ok: true, agent: toPublicAgent(updated) });
  });

  app.delete("/api/agents/:id", async (c) => {
    const denied = await requireOwner(c);
    if (denied) return denied;
    const deleted = await store.deleteAgent(c.req.param("id"));
    if (!deleted) return c.json({ error: "Not found" }, 404);
    return c.json({ ok: true });
  });

  return app;
}
