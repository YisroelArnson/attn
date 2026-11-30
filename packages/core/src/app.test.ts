import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createAttnApp } from "./app.js";
import { MemoryQueueStore } from "./store-memory.js";

describe("attn core API", () => {
  it("fails closed with 503 when ATTN_OWNER_TOKEN is unset and allowOpenLocal is false", async () => {
    const store = new MemoryQueueStore();
    const app = createAttnApp({ store, auth: {} });

    const health = await app.request("/api/health");
    assert.equal(health.status, 200);
    const healthBody = (await health.json()) as { auth: { configured: boolean } };
    assert.equal(healthBody.auth.configured, false);

    const read = await app.request("/api/items");
    assert.equal(read.status, 503);

    const write = await app.request("/api/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "blocked" }),
    });
    assert.equal(write.status, 503);

    const invite = await app.request("/api/invites", { method: "POST" });
    assert.equal(invite.status, 503);

    // Legacy static write-key route is retired
    const legacy = await app.request("/api/in/anything", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "legacy" }),
    });
    assert.equal(legacy.status, 404);
  });

  it("supports HttpOnly session cookie login, ETag 304, URL normalization, and rejects bad URL schemes", async () => {
    const store = new MemoryQueueStore();
    const app = createAttnApp({
      store,
      auth: { ownerToken: "owner-secret" },
    });

    // Unauthenticated read fails with 401
    const unauth = await app.request("https://attn.example/api/items");
    assert.equal(unauth.status, 401);

    // Bad owner token fails
    const badLogin = await app.request("https://attn.example/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "wrong" }),
    });
    assert.equal(badLogin.status, 401);

    // Valid owner token sets HttpOnly; SameSite=Strict; Secure cookie
    const login = await app.request("https://attn.example/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "owner-secret" }),
    });
    assert.equal(login.status, 200);
    const setCookie = login.headers.get("Set-Cookie") ?? "";
    assert.ok(setCookie.includes("attn_session="));
    assert.ok(setCookie.includes("HttpOnly"));
    assert.ok(setCookie.includes("SameSite=Strict"));
    assert.ok(setCookie.includes("Secure"));

    const cookiePair = setCookie.split(";")[0]!;

    // Session status check reports authenticated via cookie
    const sessionCheck = await app.request("https://attn.example/api/session", {
      headers: { Cookie: cookiePair },
    });
    const sessionBody = (await sessionCheck.json()) as { authenticated: boolean; mode: string };
    assert.equal(sessionBody.authenticated, true);
    assert.equal(sessionBody.mode, "cookie");

    // Cookie authorizes posting + blocks javascript: URL
    const jsUrl = await app.request("https://attn.example/api/items", {
      method: "POST",
      headers: { Cookie: cookiePair, "Content-Type": "application/json" },
      body: JSON.stringify({ text: "bad link", url: "javascript:alert(1)" }),
    });
    assert.equal(jsUrl.status, 400);

    // Normalizes t3-thread://v2 -> t3code://threads/
    const createdRes = await app.request("https://attn.example/api/items", {
      method: "POST",
      headers: { Cookie: cookiePair, "Content-Type": "application/json" },
      body: JSON.stringify({
        text: "Auth refactor done",
        url: "t3-thread://v2/env1/abc123",
      }),
    });
    assert.equal(createdRes.status, 201);
    const created = (await createdRes.json()) as { item: { id: string; url: string } };
    assert.equal(created.item.url, "t3code://threads/env1/abc123");

    // Cookie authorizes listing with ETag 304
    const list1 = await app.request("https://attn.example/api/items", {
      headers: { Cookie: cookiePair },
    });
    assert.equal(list1.status, 200);
    const etag = list1.headers.get("ETag");
    assert.ok(etag);

    const list2 = await app.request("https://attn.example/api/items", {
      headers: { Cookie: cookiePair, "If-None-Match": etag },
    });
    assert.equal(list2.status, 304);

    // Sign out clears cookie
    const logout = await app.request("https://attn.example/api/session", { method: "DELETE" });
    assert.equal(logout.status, 200);
    assert.ok((logout.headers.get("Set-Cookie") ?? "").includes("Max-Age=0"));
  });

  it("splits safe GET preview from atomic POST self-named claim, enforces Standard vs Full roles, and revokes cleanly", async () => {
    const store = new MemoryQueueStore();
    const app = createAttnApp({
      store,
      auth: { ownerToken: "owner-secret" },
    });

    // Owner seeds an item from another source
    await app.request("http://attn.local/api/items", {
      method: "POST",
      headers: { Authorization: "Bearer owner-secret", "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Other project update", source: "codex" }),
    });

    // 1. Owner creates a zero-input invite (no name, defaults to Standard = read_own)
    const invRes = await app.request("http://attn.local/api/invites", {
      method: "POST",
      headers: { Authorization: "Bearer owner-secret" },
    });
    assert.equal(invRes.status, 201);
    const invBody = (await invRes.json()) as {
      invite: { id: string; role: string; name: string };
      claimUrl: string;
      setupPrompt: string;
    };
    assert.equal(invBody.invite.role, "read_own");
    assert.ok(invBody.claimUrl.includes("/api/claim/"));
    assert.ok(invBody.setupPrompt.includes("POST"));

    const claimPath = new URL(invBody.claimUrl).pathname;

    // 2. Link previewers hitting GET multiple times NEVER burn the invite or receive a token
    const preview1 = await app.request(`http://attn.local${claimPath}`);
    assert.equal(preview1.status, 200);
    const previewText = await preview1.text();
    assert.ok(!/attn_bot_[0-9a-f]{16,}/.test(previewText));
    assert.ok(previewText.includes("POST"));

    const preview2 = await app.request(`http://attn.local${claimPath}?format=json`);
    assert.equal(preview2.status, 200);
    const previewJson = (await preview2.json()) as { claimed: boolean; token?: string };
    assert.equal(previewJson.claimed, false);
    assert.equal(previewJson.token, undefined);

    // 3. Agent claims via POST with its own chosen name
    const claimRes = await app.request(`http://attn.local${claimPath}?format=json`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "claude-code on MacBook" }),
    });
    assert.equal(claimRes.status, 200);
    const claimed = (await claimRes.json()) as {
      token: string;
      agent: { id: string; name: string; role: string };
      instructions: string;
    };
    assert.ok(claimed.token.startsWith("attn_bot_"));
    assert.equal(claimed.agent.name, "claude-code on MacBook");
    assert.equal(claimed.agent.role, "read_own");
    assert.ok(claimed.instructions.includes(claimed.token));

    // 4. Subsequent GET and POST both return 410 Gone (burned!)
    assert.equal((await app.request(`http://attn.local${claimPath}`)).status, 410);
    assert.equal((await app.request(`http://attn.local${claimPath}`, { method: "POST" })).status, 410);

    // 5. Standard (read_own) agent posts an item and sees ONLY its own item (not codex's)
    const postRes = await app.request("http://attn.local/api/items", {
      method: "POST",
      headers: { Authorization: `Bearer ${claimed.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text: "PR #99 ready" }),
    });
    assert.equal(postRes.status, 201);
    const posted = (await postRes.json()) as { item: { id: string; agentId: string; source: string } };
    assert.equal(posted.item.agentId, claimed.agent.id);
    assert.equal(posted.item.source, "claude-code on MacBook");

    const readOwn = await app.request("http://attn.local/api/items", {
      headers: { Authorization: `Bearer ${claimed.token}` },
    });
    assert.equal(readOwn.status, 200);
    const ownItems = (await readOwn.json()) as { items: Array<{ id: string }> };
    assert.equal(ownItems.items.length, 1);
    assert.equal(ownItems.items[0]!.id, posted.item.id);

    // Standard agent cannot archive items
    const blockedArchive = await app.request(`http://attn.local/api/items/${posted.item.id}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${claimed.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "done" }),
    });
    assert.equal(blockedArchive.status, 403);

    // 6. Owner renames agent and upgrades to Full (admin)
    const upgradeRes = await app.request(`http://attn.local/api/agents/${claimed.agent.id}`, {
      method: "PATCH",
      headers: { Authorization: "Bearer owner-secret", "Content-Type": "application/json" },
      body: JSON.stringify({ name: "MacBook Claude", role: "admin" }),
    });
    assert.equal(upgradeRes.status, 200);
    const upgraded = (await upgradeRes.json()) as { agent: { name: string; role: string } };
    assert.equal(upgraded.agent.name, "MacBook Claude");
    assert.equal(upgraded.agent.role, "admin");

    // Full agent can read all items and archive, but still cannot create invites or delete items
    const readAll = await app.request("http://attn.local/api/items", {
      headers: { Authorization: `Bearer ${claimed.token}` },
    });
    const allItems = (await readAll.json()) as { items: Array<{ id: string }> };
    assert.equal(allItems.items.length, 2);

    const archiveOk = await app.request(`http://attn.local/api/items/${posted.item.id}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${claimed.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "done" }),
    });
    assert.equal(archiveOk.status, 200);

    const noInvites = await app.request("http://attn.local/api/invites", {
      method: "POST",
      headers: { Authorization: `Bearer ${claimed.token}` },
    });
    assert.equal(noInvites.status, 401);

    const noDelete = await app.request(`http://attn.local/api/items/${posted.item.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${claimed.token}` },
    });
    assert.equal(noDelete.status, 401);

    // 7. Owner revokes agent -> immediate 403
    const revokeRes = await app.request(`http://attn.local/api/agents/${claimed.agent.id}`, {
      method: "PATCH",
      headers: { Authorization: "Bearer owner-secret", "Content-Type": "application/json" },
      body: JSON.stringify({ revoked: true }),
    });
    assert.equal(revokeRes.status, 200);

    const revokedPost = await app.request("http://attn.local/api/items", {
      method: "POST",
      headers: { Authorization: `Bearer ${claimed.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Blocked" }),
    });
    assert.equal(revokedPost.status, 403);
  });
});
