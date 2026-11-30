import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createAttnApp } from "./app.js";
import { MemoryQueueStore } from "./store-memory.js";

describe("attn core API", () => {
  it("allows write-only ingest via /api/in/:writeKey while blocking unauthenticated reads", async () => {
    const store = new MemoryQueueStore();
    const app = createAttnApp({
      store,
      auth: {
        ownerToken: "owner-secret",
        writeKey: "write-secret",
        agentReadToken: "agent-secret",
      },
    });

    // Unauthenticated read must fail
    const unauthRead = await app.request("/api/items");
    assert.equal(unauthRead.status, 401);

    // Wrong write key must fail
    const badWrite = await app.request("/api/in/wrong-key", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "hello" }),
    });
    assert.equal(badWrite.status, 401);

    // Valid write-only ingest succeeds
    const goodWrite = await app.request("/api/in/write-secret", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: "Auth refactor complete — ready for review",
        context: "Moved refresh token flow into AuthService.\nAll 14 tests green.",
        kind: "update",
        source: "claude-code",
        project: "billing-api",
        url: "t3-thread://v2/env1/abc123",
        agentId: "sess-1",
      }),
    });
    assert.equal(goodWrite.status, 201);
    const created = (await goodWrite.json()) as { ok: boolean; id: string; item: { text: string; url: string } };
    assert.equal(created.ok, true);
    assert.equal(created.item.url, "t3code://threads/env1/abc123");

    // Write key cannot read owner endpoint
    const writeKeyRead = await app.request("/api/items", {
      headers: { Authorization: "Bearer write-secret" },
    });
    assert.equal(writeKeyRead.status, 401);

    // Owner token reads list and supports ETag 304
    const ownerList = await app.request("/api/items", {
      headers: { Authorization: "Bearer owner-secret" },
    });
    assert.equal(ownerList.status, 200);
    const etag = ownerList.headers.get("ETag");
    assert.ok(etag);
    const listBody = (await ownerList.json()) as { items: Array<{ id: string }> };
    assert.equal(listBody.items.length, 1);

    const notModified = await app.request("/api/items", {
      headers: {
        Authorization: "Bearer owner-secret",
        "If-None-Match": etag,
      },
    });
    assert.equal(notModified.status, 304);

    // Scoped agent read requires project or agentId filter
    const unscopedAgent = await app.request("/api/agent/items", {
      headers: { Authorization: "Bearer agent-secret" },
    });
    assert.equal(unscopedAgent.status, 400);

    const scopedAgent = await app.request("/api/agent/items?project=billing-api", {
      headers: { Authorization: "Bearer agent-secret" },
    });
    assert.equal(scopedAgent.status, 200);
    const scopedBody = (await scopedAgent.json()) as { items: Array<{ id: string }> };
    assert.equal(scopedBody.items.length, 1);

    const otherProject = await app.request("/api/agent/items?project=other", {
      headers: { Authorization: "Bearer agent-secret" },
    });
    assert.equal(otherProject.status, 200);
    const otherBody = (await otherProject.json()) as { items: Array<{ id: string }> };
    assert.equal(otherBody.items.length, 0);

    // Owner can mark item done
    const patch = await app.request(`/api/items/${created.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer owner-secret",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "done" }),
    });
    assert.equal(patch.status, 200);

    const openAfter = await app.request("/api/items?status=open", {
      headers: { Authorization: "Bearer owner-secret" },
    });
    const openAfterBody = (await openAfter.json()) as { items: Array<{ id: string }> };
    assert.equal(openAfterBody.items.length, 0);
  });

  it("allows open write-only ingest when writeKey is not set, and blocks dangerous URL schemes", async () => {
    const store = new MemoryQueueStore();
    const app = createAttnApp({
      store,
      auth: { ownerToken: "owner-only" },
    });

    const jsUrl = await app.request("/api/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "bad link", url: "javascript:alert(1)" }),
    });
    assert.equal(jsUrl.status, 400);

    const ok = await app.request("/api/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Should I merge PR #42?", kind: "question" }),
    });
    assert.equal(ok.status, 201);
  });
});
