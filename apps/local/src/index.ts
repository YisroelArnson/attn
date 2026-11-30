import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { createAttnApp, generateItemId } from "@attn/core";
import { NodeSqliteQueueStore } from "./store-sqlite.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 8787);
const dbPath = process.env.ATTN_DB_PATH ?? resolve(__dirname, "../../../attn.db");
const webDistDir = resolve(__dirname, "../../web/dist");

const store = new NodeSqliteQueueStore(dbPath);
const app = createAttnApp({
  store,
  auth: {
    ownerToken: process.env.ATTN_OWNER_TOKEN,
    writeKey: process.env.ATTN_WRITE_KEY,
    agentReadToken: process.env.ATTN_AGENT_READ_TOKEN,
  },
});

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
};

// Serve built web app when available
app.get("*", (c) => {
  if (!existsSync(webDistDir)) {
    return c.text("attn API running. Run `npm run build --workspace=@attn/web` or `npm run dev:web` for the UI.", 200);
  }
  const reqPath = c.req.path === "/" ? "/index.html" : c.req.path;
  const candidate = resolve(webDistDir, "." + reqPath);
  const filePath = candidate.startsWith(webDistDir) && existsSync(candidate)
    ? candidate
    : join(webDistDir, "index.html");

  const body = readFileSync(filePath);
  const contentType = MIME[extname(filePath)] ?? "application/octet-stream";
  return new Response(body, { headers: { "Content-Type": contentType } });
});

async function maybeSeed() {
  if (process.env.ATTN_SEED !== "1") return;
  const existing = await store.list({ status: "all", limit: 1 });
  if (existing.length > 0) return;

  const now = Date.now();
  const samples = [
    {
      text: "Should I run the production migration now or wait for review?",
      context:
        "Staging migration completed cleanly in 1.4s with zero locks.\n• Added idx_sessions_user_created\n• Backfilled 12,480 rows\n• Waiting on your yes/no before running against prod.",
      kind: "question" as const,
      source: "claude-code",
      project: "billing-api",
      url: "https://github.com",
      createdAt: now - 2 * 60_000,
    },
    {
      text: "Auth refactor finished — 18/18 tests green, PR #142 opened",
      context:
        "Extracted token rotation out of Express middleware into AuthService.\n• Reduced middleware latency by 12ms\n• Added unit tests for refresh race conditions\n• Next: merge once CI finishes.",
      kind: "update" as const,
      source: "t3-code",
      project: "web-app",
      url: "https://github.com",
      createdAt: now - 11 * 60_000,
    },
    {
      text: "Nightly benchmark finished: p99 dropped 38% after index change",
      context:
        "Ran 50k synthetic queries against D1 replica.\n• p50: 4.2ms → 2.1ms\n• p99: 41ms → 25.4ms\n• No regressions in memory usage.",
      kind: "update" as const,
      source: "codex",
      project: "attn",
      url: "https://github.com",
      createdAt: now - 47 * 60_000,
    },
  ];

  for (const s of samples) {
    await store.create({
      id: generateItemId(s.createdAt),
      text: s.text,
      context: s.context,
      kind: s.kind,
      source: s.source,
      project: s.project,
      url: s.url,
      agentId: null,
      status: "open",
      reply: null,
      seenAt: null,
      snoozedUntil: null,
      createdAt: s.createdAt,
      updatedAt: s.createdAt,
    });
  }
}

await maybeSeed();

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`attn local server listening on http://localhost:${info.port}`);
  console.log(`SQLite DB: ${dbPath}`);
  if (process.env.ATTN_WRITE_KEY) {
    console.log(`Ingest URL: http://localhost:${info.port}/api/in/${process.env.ATTN_WRITE_KEY}`);
  } else {
    console.log(`Ingest URL: http://localhost:${info.port}/api/items`);
  }
});
