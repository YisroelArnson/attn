import { Hono } from "hono";
import { cors } from "hono/cors";
import {
  isOwnerAuthorized,
  isStaticAgentReadAuthorized,
  isStaticWriteAuthorized,
  resolveBotFromHeader,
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
  write: "Write only (post items)",
  read_own: "Write + Read own items",
  read_all: "Write + Read entire board",
  admin: "Full access (post, read all, mark done)",
};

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
    `# attn — Bot Credentials Claimed (${agent.name})`,
    ``,
    `> **IMPORTANT — PERSIST THIS NOW:** This one-time invite link is now **burned** and cannot be fetched again. Save your token and install/save this as a reusable \`attn\` skill (or into your persistent memory) right away before continuing.`,
    ``,
    `- **Bot name:** \`${agent.name}\``,
    `- **Bot ID:** \`${agent.id}\``,
    `- **Permission level:** \`${agent.role}\` — ${ROLE_LABELS[agent.role]}`,
    ...(agent.project ? [`- **Default project:** \`${agent.project}\``] : []),
    `- **Base URL:** \`${baseUrl}\``,
    `- **Bearer Token:** \`${token}\``,
    ``,
    `---`,
    ``,
    `## 1. Save as a Persistent Skill & Store Credentials`,
    ``,
    `### Option A: Local coding agents (Claude Code, Codex, Gemini, Cursor)`,
    `Run this once to save your credentials (never commit tokens to git) and install the \`attn\` skill across all local agents:`,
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
    `2. Save a new skill file named \`attn/SKILL.md\` in your skills directory (or fetch the latest directly from \`https://raw.githubusercontent.com/YisroelArnson/attn/main/skills/attn/SKILL.md\`) with:`,
    `   - **name:** \`attn\``,
    `   - **description:** Send concise status updates or attention-needed questions to the user's attn queue whenever finishing a meaningful milestone, hitting a blocker, or needing a quick human decision.`,
    `   - **instructions:** the API endpoints and formatting rules below.`,
    ``,
    `### Option C: Memory-only bots (no filesystem)`,
    `Store the **Base URL**, **Bearer Token**, **Permission level**, and the endpoint rules below into your persistent long-term memory right now so you can ping the user's \`attn\` queue in future sessions.`,
    ``,
    `---`,
    ``,
    `## 2. Post an Update or Question (\`POST ${baseUrl}/api/items\`)`,
    ``,
    `Send a message whenever you finish a meaningful milestone, hit a blocker, or need a quick human decision (don't spam minor tool steps):`,
    ``,
    "```bash",
    `curl -sS -X POST "${baseUrl}/api/items" \\`,
    `  -H "Authorization: Bearer ${token}" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '{"text":"Short scannable headline (<= 90 chars)","context":"• What changed\\n• Current status\\n• Next step or decision needed","kind":"update","source":"${agent.name}","project":"${agent.project ?? "general"}","url":"https://..."}'`,
    "```",
    ``,
    `- \`kind\`: \`"update"\` (default) or \`"question"\``,
    `- \`text\` *(required)*: concise headline with no filler greetings`,
    `- \`context\`: 2–5 short bullet points shown on iOS long-press / desktop Space peek`,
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
      `## 4. Mark Items Done / Reopen (\`PATCH ${baseUrl}/api/items/<id>\`)`,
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
    `After saving your credentials and skill, send one quick confirmation ping to \`POST ${baseUrl}/api/items\` so the user sees \`${agent.name}\` connected in their app. Permissions can be adjusted or revoked anytime from **attn**.`
  );

  return lines.join("\n") + "\n";
}

export function createAttnApp(options: CreateAttnAppOptions) {
  const { store, auth = {}, now = () => Date.now() } = options;
  const app = new Hono();

  app.use(
    "/api/*",
    cors({
      origin: "*",
      allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization", "X-Write-Key", "If-None-Match"],
      exposeHeaders: ["ETag"],
      maxAge: 86400,
    })
  );

  app.get("/api/health", (c) => {
    return c.json({
      ok: true,
      name: "attn",
      auth: {
        ownerProtected: Boolean(auth.ownerToken),
        writeKeyRequired: Boolean(auth.writeKey),
        agentReadEnabled: Boolean(auth.agentReadToken || auth.ownerToken),
      },
    });
  });

  async function handleIngest(c: any, pathWriteKey?: string) {
    const authHeader = c.req.header("Authorization");
    const botRes = await resolveBotFromHeader(store, authHeader);
    if (botRes.status === "revoked") {
      return c.json({ error: "Bot token has been revoked" }, 403);
    }

    let authedBot: AttnAgent | null = null;
    if (botRes.status === "active") {
      authedBot = botRes.agent;
    } else {
      const staticOk = isStaticWriteAuthorized(auth, {
        authHeader,
        writeKeyHeader: c.req.header("X-Write-Key"),
        pathWriteKey,
      });
      if (!staticOk) {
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
      // When authenticated via a bot token, always stamp its server-verified bot ID
      agentId: authedBot ? authedBot.id : parsed.value.agentId ?? null,
      status: "open",
      reply: null,
      seenAt: null,
      snoozedUntil: null,
      createdAt: ts,
      updatedAt: ts,
    };

    const created = await store.create(item);
    if (authedBot) {
      void store.touchAgentLastUsed(authedBot.id, ts).catch(() => {});
    }
    return c.json({ ok: true, id: created.id, item: created }, 201);
  }

  // Write-only ingest endpoints (also accept bot tokens)
  app.post("/api/items", (c) => handleIngest(c));
  app.post("/api/in/:writeKey", (c) => handleIngest(c, c.req.param("writeKey")));

  // Scoped agent read-back
  app.get("/api/agent/items", async (c) => {
    const authHeader = c.req.header("Authorization");
    const statusParam = c.req.query("status");
    const status: AttnStatus | "all" =
      statusParam === "done" || statusParam === "all" || statusParam === "open" ? statusParam : "all";
    const limitParam = Number(c.req.query("limit") ?? 50);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 100) : 50;

    // 1. Check per-bot token first
    const botRes = await resolveBotFromHeader(store, authHeader);
    if (botRes.status === "revoked") {
      return c.json({ error: "Bot token has been revoked" }, 403);
    }
    if (botRes.status === "active") {
      const bot = botRes.agent;
      void store.touchAgentLastUsed(bot.id, now()).catch(() => {});
      if (bot.role === "write") {
        return c.json({ error: "Forbidden: this bot only has write permission" }, 403);
      }
      if (bot.role === "read_own") {
        const items = await store.list({ status, agentId: bot.id, limit });
        return c.json({ items });
      }
      // read_all or admin
      const project = c.req.query("project")?.trim() || undefined;
      const agentId = c.req.query("agentId")?.trim() || undefined;
      const items = await store.list({ status, project, agentId, limit });
      return c.json({ items });
    }

    // 2. Fallback to legacy static ATTN_AGENT_READ_TOKEN / OWNER_TOKEN
    if (!isStaticAgentReadAuthorized(auth, authHeader)) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    const project = c.req.query("project")?.trim() || undefined;
    const agentId = c.req.query("agentId")?.trim() || undefined;
    if (!project && !agentId) {
      return c.json({ error: "Scoped read requires at least one of ?project= or ?agentId=" }, 400);
    }

    const items = await store.list({ status, project, agentId, limit });
    return c.json({ items });
  });

  // Queue list (owner OR bots with read_own / read_all / admin)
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
      return c.json({ error: "Bot token has been revoked" }, 403);
    }
    if (botRes.status === "active") {
      const bot = botRes.agent;
      void store.touchAgentLastUsed(bot.id, now()).catch(() => {});
      if (bot.role === "write") {
        return c.json({ error: "Forbidden: this bot only has write permission" }, 403);
      }
      if (bot.role === "read_own") {
        forcedAgentId = bot.id;
      }
    } else if (!isOwnerAuthorized(auth, authHeader)) {
      return c.json({ error: "Unauthorized" }, 401);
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
      return c.json({ error: "Bot token has been revoked" }, 403);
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
    if (!isOwnerAuthorized(auth, authHeader)) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    if (!item) return c.json({ error: "Not found" }, 404);
    return c.json({ item });
  });

  app.patch("/api/items/:id", async (c) => {
    const authHeader = c.req.header("Authorization");
    const botRes = await resolveBotFromHeader(store, authHeader);
    if (botRes.status === "revoked") {
      return c.json({ error: "Bot token has been revoked" }, 403);
    }
    if (botRes.status === "active") {
      if (botRes.agent.role !== "admin") {
        return c.json({ error: "Forbidden: requires admin bot permission" }, 403);
      }
      void store.touchAgentLastUsed(botRes.agent.id, now()).catch(() => {});
    } else if (!isOwnerAuthorized(auth, authHeader)) {
      return c.json({ error: "Unauthorized" }, 401);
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
    if (!isOwnerAuthorized(auth, c.req.header("Authorization"))) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    const deleted = await store.delete(c.req.param("id"));
    if (!deleted) return c.json({ error: "Not found" }, 404);
    return c.json({ ok: true });
  });

  app.post("/api/items/mark-all-done", async (c) => {
    if (!isOwnerAuthorized(auth, c.req.header("Authorization"))) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    const count = await store.markAllDone(now());
    return c.json({ ok: true, count });
  });

  // =========================================================================
  // One-Time Invite Links & Connected Bot Management (Owner Only + Public Claim)
  // =========================================================================

  app.post("/api/invites", async (c) => {
    if (!isOwnerAuthorized(auth, c.req.header("Authorization"))) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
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

    const botPrompt = `Fetch ${claimUrl} (one-time invite link) to claim your attn queue credentials, save it as a persistent skill/memory, and send a confirmation ping.`;
    const localAgentPrompt = [
      `Set up my attn attention queue on this machine:`,
      `1. Fetch ${claimUrl} (one-time invite link) to claim my scoped token and endpoint.`,
      `2. Save the endpoint to ~/.config/attn/url and token to ~/.config/attn/token (chmod 600).`,
      `3. Run \`npx -y skills add YisroelArnson/attn -g -a claude-code -a codex -a gemini-cli -a cursor -y\` to install the attn skill across all local agents.`,
      `4. Send a quick confirmation ping so I see it connected.`,
    ].join("\n");

    return c.json(
      {
        ok: true,
        invite: toPublicInvite(created),
        claimUrl,
        botPrompt,
        localAgentPrompt,
      },
      201
    );
  });

  app.get("/api/invites", async (c) => {
    if (!isOwnerAuthorized(auth, c.req.header("Authorization"))) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    const invites = await store.listActiveInvites(now());
    return c.json({ invites: invites.map(toPublicInvite) });
  });

  app.delete("/api/invites/:id", async (c) => {
    if (!isOwnerAuthorized(auth, c.req.header("Authorization"))) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    const deleted = await store.deleteInvite(c.req.param("id"));
    if (!deleted) return c.json({ error: "Not found" }, 404);
    return c.json({ ok: true });
  });

  async function handleClaim(c: any) {
    const rawCode = c.req.param("code")?.trim();
    if (!rawCode) {
      return c.text("Invalid invite link.", 400);
    }

    const ts = now();
    const codeHash = await sha256Hex(rawCode);
    const rawToken = generateBotToken();
    const tokenHash = await sha256Hex(rawToken);

    const placeholderAgent: AttnAgent = {
      id: generateAgentId(ts),
      name: "",
      role: "write",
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
  }

  app.get("/api/claim/:code", handleClaim);
  app.post("/api/claim/:code", handleClaim);

  // Connected Bots management (owner only)
  app.get("/api/agents", async (c) => {
    if (!isOwnerAuthorized(auth, c.req.header("Authorization"))) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    const agents = await store.listAgents();
    return c.json({ agents: agents.map(toPublicAgent) });
  });

  app.patch("/api/agents/:id", async (c) => {
    if (!isOwnerAuthorized(auth, c.req.header("Authorization"))) {
      return c.json({ error: "Unauthorized" }, 401);
    }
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
    if (!isOwnerAuthorized(auth, c.req.header("Authorization"))) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    const deleted = await store.deleteAgent(c.req.param("id"));
    if (!deleted) return c.json({ error: "Not found" }, 404);
    return c.json({ ok: true });
  });

  return app;
}
