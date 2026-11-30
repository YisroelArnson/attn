import { createAttnApp, D1QueueStore, type D1DatabaseLike } from "@attn/core";

export interface Env {
  DB: D1DatabaseLike;
  ASSETS?: { fetch(request: Request): Promise<Response> };
  ATTN_OWNER_TOKEN?: string;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/") && env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    const store = new D1QueueStore(env.DB);
    const app = createAttnApp({
      store,
      auth: {
        ownerToken: env.ATTN_OWNER_TOKEN,
      },
    });

    return app.fetch(request, env, ctx);
  },
};
