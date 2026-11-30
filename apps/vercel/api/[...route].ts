import { handle } from "hono/vercel";
import { createClient } from "@libsql/client";
import { neon } from "@neondatabase/serverless";
import {
  createAttnApp,
  LibSqlQueueStore,
  MemoryQueueStore,
  PostgresQueueStore,
  type QueueStore,
} from "@attn/core";

let cachedStore: QueueStore | null = null;

function getStore(): QueueStore {
  if (cachedStore) return cachedStore;

  const tursoUrl = process.env.TURSO_DATABASE_URL;
  if (tursoUrl) {
    const client = createClient({
      url: tursoUrl,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });
    cachedStore = new LibSqlQueueStore(client as any);
    return cachedStore;
  }

  const pgUrl = process.env.POSTGRES_URL ?? process.env.DATABASE_URL;
  if (pgUrl) {
    const sql = neon(pgUrl, { fullResults: true });
    cachedStore = new PostgresQueueStore(async (query, params = []) => {
      const res = await sql.query(query, params);
      return {
        rows: (res.rows ?? []) as Record<string, unknown>[],
        rowCount: res.rowCount ?? res.rows?.length ?? 0,
      };
    });
    return cachedStore;
  }

  console.warn(
    "[attn/vercel] Neither TURSO_DATABASE_URL nor POSTGRES_URL/DATABASE_URL is set. Falling back to ephemeral in-memory storage."
  );
  cachedStore = new MemoryQueueStore();
  return cachedStore;
}

const app = createAttnApp({
  store: getStore(),
  auth: {
    ownerToken: process.env.ATTN_OWNER_TOKEN,
    writeKey: process.env.ATTN_WRITE_KEY,
    agentReadToken: process.env.ATTN_AGENT_READ_TOKEN,
  },
});

export const GET = handle(app);
export const POST = handle(app);
export const PATCH = handle(app);
export const DELETE = handle(app);
export const OPTIONS = handle(app);
