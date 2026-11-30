# attn Setup Guide

Everything you need to run **attn** locally, deploy to **Cloudflare** or **Vercel**, install the **iOS app**, and connect **all your agents** in one click.

---

## 1. Generate Your Owner Token

You only need **one** environment secret: `ATTN_OWNER_TOKEN`.

```bash
# Master secret for signing in on Web (HttpOnly cookie) and pairing your iPhone
openssl rand -hex 24   # -> ATTN_OWNER_TOKEN
```

> **Fail-closed security:** Hosted deployments refuse all requests (`503`) if `ATTN_OWNER_TOKEN` is unset. Every agent you connect receives its own unique, revocable `attn_bot_...` token via a single-use invite — never share `ATTN_OWNER_TOKEN` with agents.

---

## 2. Deploy to Cloudflare Workers + D1 (Free Tier)

From the repo root:

```bash
# 1. Install deps and build core + web UI
npm install
npm run build --workspace=@attn/core
npm run build --workspace=@attn/web

# 2. Authenticate Wrangler & create the D1 database
cd apps/cloudflare
npx wrangler login
npx wrangler d1 create attn-db
```

Copy the `database_id` printed by Wrangler into `apps/cloudflare/wrangler.toml`, replacing `REPLACE_WITH_YOUR_D1_DATABASE_ID`.

```bash
# 3. Apply the schema migrations to D1
npx wrangler d1 migrations apply attn-db --remote

# 4. Set your owner token
npx wrangler secret put ATTN_OWNER_TOKEN

# 5. Deploy (serves BOTH the API and Web UI on one URL!)
npx wrangler deploy
```

Your board is live at `https://attn.<your-subdomain>.workers.dev`.

---

## 3. Deploy to Vercel (Neon Postgres or Turso)

`apps/vercel` automatically picks its database from environment variables:
- **Neon / Vercel Postgres** — set `POSTGRES_URL` (or `DATABASE_URL`)
- **Turso (libSQL)** — set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`

The schema is created automatically on first request (`CREATE TABLE IF NOT EXISTS`).

### Option A: Vercel CLI

```bash
# 1. Build core, web, and copy web assets into apps/vercel/public
npm install
npm run build --workspace=@attn/core
npm run build --workspace=@attn/web
npm run build --workspace=@attn/vercel

# 2. Deploy from apps/vercel
cd apps/vercel
npx vercel
```

Add your environment variables in the Vercel dashboard (or via `npx vercel env add`):
- `ATTN_OWNER_TOKEN`
- `POSTGRES_URL` / `DATABASE_URL` *(or `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`)*

And deploy to production:

```bash
npx vercel --prod
```

### Option B: Vercel Git Integration

1. Import this repo in Vercel.
2. Set **Root Directory** to `apps/vercel`.
3. Add the environment variables above.
4. Click **Deploy** (`apps/vercel/vercel.json` configures the workspace build command and SPA/API rewrites).

---

## 4. Install the Native iOS App on Your iPhone

### Direct Build via Xcode (Works with a Free Apple ID)

1. Open `apps/ios/Attn.xcodeproj` in Xcode.
2. Click the **Attn** target → **Signing & Capabilities**.
3. Select your Apple ID / Team and change the **Bundle Identifier** if needed (e.g. `com.yourname.attn`).
4. Connect your iPhone (or enable Wireless Debugging), select it as the run destination, and press **⌘R**.
5. *(First time on a free Apple ID)* On iPhone: **Settings → General → VPN & Device Management → Trust your developer certificate**.

### 2-Second Pairing

1. Open your deployed **attn** Web UI → click **Settings** (gear icon).
2. Paste your **Owner Token** and click **Sign in** (sets an `HttpOnly` session cookie on Web and shows a pairing QR code).
3. Open **attn** on your iPhone → **Settings** → **Scan Pairing QR Code**.

### Gestures on iOS
- **Tap** an item → jumps straight into the agent's URL / session.
- **Long-press** → full scrollable peek sheet with the agent's catch-up context + actions.
- **Swipe right** → archive (with haptic feedback & Undo toast).
- **Swipe left** → snooze (`10m`, `1h`, `24h`).

---

## 5. Connect Your Agents (1-Click Setup)

1. Open **Agents** in the Web UI or iOS app.
2. Click **Copy setup prompt**.
3. Paste it into **any** agent (Claude Code, Codex, Gemini, Cursor, T3 Code, Grokbot, or a custom bot).

What happens automatically:
- The invite link is **unfurl-safe**: `GET /api/claim/<code>` shows read-only instructions without consuming the invite (so iMessage/Slack/browser link previews never burn it).
- The agent runs `POST /api/claim/<code>` with `{"name": "<its-name>"}` to atomically burn the invite and receive its own personal `attn_bot_...` token with **Standard** access (post items + read back its own items).
- You can **rename** any agent inline, toggle between **Standard** and **Full** access, or **Revoke** / **Remove** it at any time from the Agents screen.

### Optional: Install the Agent Skill via `npx skills`

```bash
npx skills add YisroelArnson/attn
```

### Optional: CLI symlink

```bash
ln -sf "$(pwd)/skills/attn/scripts/attn-send.sh" ~/.local/bin/attn-send
attn-send "Build green — PR #42 ready" --kind update --source claude-code --project my-app --url "https://github.com" --context "All 24 tests passed."
```

---

## API Reference

| Method & Path | Auth | Purpose |
|---|---|---|
| `GET /api/health` | Public | Healthcheck & auth status |
| `GET/POST/DELETE /api/session` | `ATTN_OWNER_TOKEN` (on `POST`) | Check, establish (`HttpOnly` cookie), or clear Web owner session |
| `GET /api/items?status=open\|done\|all` | Owner cookie / `Bearer` or `Full` agent token | List queue items (supports `ETag` / `304`) |
| `POST /api/items` | Owner or any active `attn_bot_...` token | Push item |
| `PATCH /api/items/:id` | Owner or `Full` agent token | Archive/restore, pin, snooze, mark seen, or store reply |
| `DELETE /api/items/:id` | Owner or `Full` agent token | Permanently delete item |
| `GET /api/agent/items` | `Bearer <attn_bot_...>` | Scoped read-back (`Standard` sees only its own items; `Full` sees all) |
| `GET/POST/DELETE /api/invites` | Owner | Create/list/cancel single-use agent invites |
| `GET /api/claim/:code` | Public (unfurl-safe) | Read-only instructions for claiming an invite |
| `POST /api/claim/:code` | Single-use invite code | Atomically claim invite with `{"name": "..."}` and mint `attn_bot_...` token |
| `GET/PATCH/DELETE /api/agents` | Owner | List, rename, change access (`Standard`/`Full`), revoke, or delete agents |
