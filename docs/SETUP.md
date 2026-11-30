# attn Setup Guide

Everything you need to run **attn** locally, deploy to **Cloudflare** or **Vercel**, install the **iOS app**, and wire up **all your agents**.

---

## 1. Generate Your Keys

Generate two random secrets (and an optional third if you want agents to query back their own project's items):

```bash
# Used by your iPhone & Web UI to read/dismiss items
openssl rand -hex 24   # -> ATTN_OWNER_TOKEN

# Write-only key embedded in your agent ingest URL (/api/in/<writeKey>)
# Cannot read any items on your board!
openssl rand -hex 18   # -> ATTN_WRITE_KEY

# Optional: allows agents to read back ONLY items matching ?project= or ?agentId=
openssl rand -hex 18   # -> ATTN_AGENT_READ_TOKEN
```

> **Tip:** If you leave `ATTN_WRITE_KEY` unset, `POST /api/items` is completely unauthenticated (still write-only — reading still requires `ATTN_OWNER_TOKEN`). Setting `ATTN_WRITE_KEY` is recommended on public URLs so random bots can't spam your queue, while keeping agent setup to a single URL (`https://<your-host>/api/in/<ATTN_WRITE_KEY>`).

---

## 2. Deploy to Cloudflare Workers + D1 (Recommended — Free Tier)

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
# 3. Apply the schema migration to D1
npx wrangler d1 migrations apply attn-db --remote

# 4. Set your secrets
npx wrangler secret put ATTN_OWNER_TOKEN
npx wrangler secret put ATTN_WRITE_KEY
# Optional:
npx wrangler secret put ATTN_AGENT_READ_TOKEN

# 5. Deploy (serves BOTH the API and Web UI on one URL!)
npx wrangler deploy
```

Your board is live at `https://attn.<your-subdomain>.workers.dev` and your write-only agent ingest URL is:
`https://attn.<your-subdomain>.workers.dev/api/in/<ATTN_WRITE_KEY>`

---

## 3. Deploy to Vercel (Turso or Neon Postgres)

`apps/vercel` automatically picks its database from environment variables:
- **Turso (libSQL)** — set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`
- **Neon / Vercel Postgres** — set `POSTGRES_URL` (or `DATABASE_URL`)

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

Then add your environment variables in the Vercel dashboard (or via `npx vercel env add`):
- `ATTN_OWNER_TOKEN`
- `ATTN_WRITE_KEY`
- `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` *(or `POSTGRES_URL` / `DATABASE_URL`)*
- Optional: `ATTN_AGENT_READ_TOKEN`

And redeploy to production:

```bash
npx vercel --prod
```

### Option B: Vercel Git Integration

1. Import this repo in Vercel.
2. Set **Root Directory** to `apps/vercel`.
3. Add the environment variables above.
4. Click **Deploy** (`apps/vercel/vercel.json` already configures the workspace build command and SPA/API rewrites).

---

## 4. Install the Native iOS App on Your iPhone

### Direct Build via Xcode (Works with a Free Apple ID)

1. Open `apps/ios/Attn.xcodeproj` in Xcode.
2. Click the **Attn** target → **Signing & Capabilities**.
3. Select your Apple ID / Team and change the **Bundle Identifier** if needed (e.g. `com.yourname.attn`).
4. Connect your iPhone (or enable Wireless Debugging), select it as the run destination, and press **⌘R**.
5. *(First time on a free Apple ID)* On iPhone: **Settings → General → VPN & Device Management → Trust your developer certificate**.

### TestFlight (Paid Apple Developer Account)

1. In Xcode, choose **Product → Archive** → **Distribute App → TestFlight & App Store**.
2. Install via the TestFlight app on your iPhone (no 7-day re-signing!).

### 2-Second Pairing

1. Open your deployed **attn** Web UI → click **Connect**.
2. Enter your **Owner Token** and click **Save** (a QR code appears automatically).
3. Open **attn** on your iPhone → **Settings** → **Scan Pairing QR Code**.

### Gestures on iOS
- **Tap** an item → jumps straight into the agent's URL / session.
- **Long-press (hard press)** → native iOS peek-and-pop card with the agent's full catch-up context + actions.
- **Swipe left or right** → instant Done (with haptic feedback & Undo pill).

---

## 5. Connect Your Agents (Claude Code, Codex, Gemini, T3 Code, Cursor, Grokbot)

### One-command install via `npx skills` (Recommended)

Once pushed to GitHub, wire up **all** installed coding agents on any machine in one command:

```bash
npx skills add YisroelArnson/attn
```

Then save your write-only ingest URL once on that machine (so it stays out of git/dotfiles):

```bash
mkdir -p ~/.config/attn && chmod 700 ~/.config/attn
printf '%s' "https://<your-host>/api/in/<ATTN_WRITE_KEY>" > ~/.config/attn/url
chmod 600 ~/.config/attn/url
```

*(Alternatively, export `ATTN_URL="https://<your-host>/api/in/<ATTN_WRITE_KEY>"` in `~/.zshrc`.)*

### Other agents (Grokbot / web bots / custom prompts)

Paste the `curl` snippet from `skills/attn/SKILL.md` (with your write-only `ATTN_URL`) into the agent's system prompt or tool instructions.

### Optional CLI symlink

```bash
ln -sf "$(pwd)/skills/attn/scripts/attn-send.sh" ~/.local/bin/attn-send
attn-send "Build green — PR #42 ready" --kind update --source claude-code --project my-app --url "https://github.com" --context "All 24 tests passed."
```

---

## API Reference

| Method & Path | Auth | Purpose |
|---|---|---|
| `GET /api/health` | Public | Healthcheck & auth mode info |
| `POST /api/in/:writeKey` | Write-only key in URL | Push item (cannot read existing items) |
| `POST /api/items` | `X-Write-Key` / `Bearer` (or open if `ATTN_WRITE_KEY` unset) | Push item |
| `GET /api/agent/items?project=...&agentId=...` | `Bearer <ATTN_AGENT_READ_TOKEN>` | Scoped read-back for agents |
| `GET /api/items?status=open\|done\|all` | `Bearer <ATTN_OWNER_TOKEN>` | List queue items (supports `ETag` / `304`) |
| `PATCH /api/items/:id` | `Bearer <ATTN_OWNER_TOKEN>` | Mark `done`/`open`, set `seenAt`, or store `reply` |
| `DELETE /api/items/:id` | `Bearer <ATTN_OWNER_TOKEN>` | Permanently delete item |
| `POST /api/items/mark-all-done` | `Bearer <ATTN_OWNER_TOKEN>` | Clear all open items |
