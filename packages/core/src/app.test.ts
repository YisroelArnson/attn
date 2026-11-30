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

  it("supports one-time invite links, live permission changes, and bot revocation", async () => {
    const store = new MemoryQueueStore();
    const app = createAttnApp({
      store,
      auth: { ownerToken: "owner-secret", writeKey: "static-write" },
    });

    // Seed an item from another agent first
    await app.request("/api/in/static-write", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Other agent item", source: "codex" }),
    });

    // 1. Owner creates a one-time invite for grokbot with write-only permission
    const invRes = await app.request("http://attn.local/api/invites", {
      method: "POST",
      headers: {
        Authorization: "Bearer owner-secret",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "grokbot", role: "write", project: "research" }),
    });
    assert.equal(invRes.status, 201);
    const invBody = (await invRes.json()) as {
      claimUrl: string;
      botPrompt: string;
      localAgentPrompt: string;
    };
    assert.ok(invBody.claimUrl.includes("/api/claim/"));
    assert.ok(invBody.localAgentPrompt.includes("npx -y skills add YisroelArnson/attn"));

    // 2. Bot claims the invite (JSON format)
    const claimPath = new URL(invBody.claimUrl).pathname;
    const claimRes = await app.request(`http://attn.local${claimPath}?format=json`);
    assert.equal(claimRes.status, 200);
    const claimed = (await claimRes.json()) as {
      token: string;
      agent: { id: string; name: string; role: string };
      instructions: string;
    };
    assert.ok(claimed.token.startsWith("attn_bot_"));
    assert.equal(claimed.agent.name, "grokbot");
    assert.equal(claimed.agent.role, "write");
    assert.ok(claimed.instructions.includes(claimed.token));

    // 3. Second claim must fail (410 Gone — burned!)
    const secondClaim = await app.request(`http://attn.local${claimPath}`);
    assert.equal(secondClaim.status, 410);

    // 4. Write-only bot can POST, cannot READ
    const postItem = await app.request("/api/items", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${claimed.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text: "Grokbot report ready" }),
    });
    assert.equal(postItem.status, 201);
    const posted = (await postItem.json()) as { item: { id: string; agentId: string; source: string; project: string } };
    assert.equal(posted.item.agentId, claimed.agent.id);
    assert.equal(posted.item.source, "grokbot");
    assert.equal(posted.item.project, "research");

    const blockedRead = await app.request("/api/agent/items", {
      headers: { Authorization: `Bearer ${claimed.token}` },
    });
    assert.equal(blockedRead.status, 403);

    // 5. Owner upgrades grokbot live to read_own
    const upgradeOwn = await app.request(`/api/agents/${claimed.agent.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer owner-secret",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ role: "read_own" }),
    });
    assert.equal(upgradeOwn.status, 200);

    const readOwn = await app.request("/api/agent/items", {
      headers: { Authorization: `Bearer ${claimed.token}` },
    });
    assert.equal(readOwn.status, 200);
    const ownItems = (await readOwn.json()) as { items: Array<{ id: string }> };
    assert.equal(ownItems.items.length, 1);
    assert.equal(ownItems.items[0]!.id, posted.item.id);

    // 6. Owner upgrades grokbot to read_all (sees both items, still cannot PATCH done)
    await app.request(`/api/agents/${claimed.agent.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer owner-secret",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ role: "read_all" }),
    });
    const readAll = await app.request("/api/items", {
      headers: { Authorization: `Bearer ${claimed.token}` },
    });
    assert.equal(readAll.status, 200);
    const allItems = (await readAll.json()) as { items: Array<{ id: string }> };
    assert.equal(allItems.items.length, 2);

    const forbiddenPatch = await app.request(`/api/items/${posted.item.id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${claimed.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "done" }),
    });
    assert.equal(forbiddenPatch.status, 403);

    // 7. Owner revokes grokbot — immediately blocked (403)
    const revoke = await app.request(`/api/agents/${claimed.agent.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer owner-secret",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ revoked: true }),
    });
    assert.equal(revoke.status, 200);

    const revokedPost = await app.request("/api/items", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${claimed.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text: "Should fail" }),
    });
    assert.equal(revokedPost.status, 403);
  });
});
