import { Hono } from "hono";
import { cors } from "hono/cors";
import { isAgentReadAuthorized, isOwnerAuthorized, isWriteAuthorized } from "./auth.js";
import type { AttnAuthConfig, AttnItem, AttnKind, AttnStatus, QueueStore } from "./types.js";
import { generateItemId, validateCreateInput, validateUpdateInput } from "./validation.js";

export interface CreateAttnAppOptions {
  store: QueueStore;
  auth?: AttnAuthConfig;
  now?: () => number;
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
    const authorized = isWriteAuthorized(auth, {
      authHeader: c.req.header("Authorization"),
      writeKeyHeader: c.req.header("X-Write-Key"),
      pathWriteKey,
    });
    if (!authorized) {
      return c.json({ error: "Unauthorized" }, 401);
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
      source: parsed.value.source ?? null,
      project: parsed.value.project ?? null,
      url: parsed.value.url ?? null,
      agentId: parsed.value.agentId ?? null,
      status: "open",
      reply: null,
      seenAt: null,
      createdAt: ts,
      updatedAt: ts,
    };

    const created = await store.create(item);
    // Return only the newly created receipt (never leaks other queue items)
    return c.json({ ok: true, id: created.id, item: created }, 201);
  }

  // Write-only ingest endpoints
  app.post("/api/items", (c) => handleIngest(c));
  app.post("/api/in/:writeKey", (c) => handleIngest(c, c.req.param("writeKey")));

  // Scoped agent read-back (requires AGENT_READ_TOKEN or OWNER_TOKEN + project or agentId filter)
  app.get("/api/agent/items", async (c) => {
    if (!isAgentReadAuthorized(auth, c.req.header("Authorization"))) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    const project = c.req.query("project")?.trim() || undefined;
    const agentId = c.req.query("agentId")?.trim() || undefined;
    if (!project && !agentId) {
      return c.json({ error: "Scoped read requires at least one of ?project= or ?agentId=" }, 400);
    }
    const statusParam = c.req.query("status");
    const status: AttnStatus | "all" =
      statusParam === "done" || statusParam === "all" || statusParam === "open" ? statusParam : "all";
    const limitParam = Number(c.req.query("limit") ?? 50);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 100) : 50;

    const items = await store.list({ status, project, agentId, limit });
    return c.json({ items });
  });

  // Owner endpoints
  app.get("/api/items", async (c) => {
    if (!isOwnerAuthorized(auth, c.req.header("Authorization"))) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const statusParam = c.req.query("status");
    const status: AttnStatus | "all" =
      statusParam === "done" || statusParam === "all" || statusParam === "open" ? statusParam : "open";
    const kindParam = c.req.query("kind");
    const kind: AttnKind | undefined =
      kindParam === "update" || kindParam === "question" ? kindParam : undefined;
    const project = c.req.query("project")?.trim() || undefined;
    const limitParam = Number(c.req.query("limit") ?? 100);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 100;

    const version = await store.getVersion();
    const etag = `"${version}:${status}:${kind ?? ""}:${project ?? ""}:${limit}"`;
    const ifNoneMatch = c.req.header("If-None-Match");

    c.header("ETag", etag);
    c.header("Cache-Control", "no-cache");

    if (ifNoneMatch && ifNoneMatch === etag) {
      return c.body(null, 304);
    }

    const items = await store.list({ status, kind, project, limit });
    return c.json({ items, version });
  });

  app.get("/api/items/:id", async (c) => {
    if (!isOwnerAuthorized(auth, c.req.header("Authorization"))) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    const item = await store.get(c.req.param("id"));
    if (!item) return c.json({ error: "Not found" }, 404);
    return c.json({ item });
  });

  app.patch("/api/items/:id", async (c) => {
    if (!isOwnerAuthorized(auth, c.req.header("Authorization"))) {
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

  return app;
}
