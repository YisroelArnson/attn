# attn

A dead-simple, ultra-fast attention queue for your AI agents.

Any agent (Claude Code, Codex, Gemini, T3 Code, Grokbot, scripts, CI) sends a single HTTP `POST` with a short line of text, optional catch-up context, and a link back to where it's working. You glance at the queue on iPhone or Web, **long-press to peek** at full context, **tap to jump straight into the agent session**, and **swipe to clear**.

## Architecture

- **`packages/core`** — Shared Hono API, fail-closed auth (`ATTN_OWNER_TOKEN` + `HttpOnly` cookie Web sessions + per-agent revocable `attn_bot_...` tokens via unfurl-safe single-use invites), ETag/304 sync, and pluggable storage adapters (`Memory`, `D1`, `libSQL/Turso`, `Postgres/Neon`).
- **`apps/local`** — Instant zero-config local server powered by Node's built-in `node:sqlite`.
- **`apps/cloudflare`** — Cloudflare Worker + D1 + Workers Static Assets (Web UI & API on one global edge URL).
- **`apps/vercel`** — Vercel Functions + Turso (libSQL) or Neon Postgres + static Web UI.
- **`apps/web`** — Minimal Web UI built with Vercel's [`@ui-sdk/react`](https://ui-sdk.dev) primitives (`SegmentedControl`, `Dialog`, `useShortcut`), long-press/Space peek preview, and instant iPhone QR pairing.
- **`apps/ios`** — Native SwiftUI iOS app with real iOS `.contextMenu` peek-and-pop previews, swipe-to-done with haptics, Keychain storage, and camera QR pairing.
- **`skills/attn/SKILL.md`** — Portable Agent Skill installable via `npx skills add YisroelArnson/attn` (zero SDKs or MCP servers required).

## Quick Start (Local)

```bash
npm install
npm run build --workspace=@attn/core
npm run build --workspace=@attn/web
ATTN_SEED=1 npm run dev
```

Open **http://localhost:8787** and send a test ping from any terminal:

```bash
curl -sS -X POST http://localhost:8787/api/items \
  -H "Content-Type: application/json" \
  -d '{
    "text": "Auth refactor done — 18/18 tests passing",
    "context": "Extracted token refresh into AuthService.\n• All unit tests green\n• Ready to merge",
    "kind": "update",
    "source": "claude-code",
    "project": "billing-api",
    "url": "https://github.com"
  }'
```

## Full Setup Guides

See **[docs/SETUP.md](./docs/SETUP.md)** for step-by-step instructions to deploy to **Cloudflare Workers**, **Vercel**, install the **iOS app on your iPhone**, and connect **any AI agent**.
