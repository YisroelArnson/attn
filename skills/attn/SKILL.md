---
name: attn
description: Send concise status updates or attention-needed questions to the user's attn queue so they can catch up at a glance and tap straight back into this agent session. Use whenever you finish a meaningful milestone, hit a blocker, or need a quick human decision.
---

# attn — Agent Attention Queue

Use `attn` to drop short, scannable updates or questions into the user's personal attention queue.

## Configuration

Each connected agent uses its own revocable bearer token (`attn_bot_...`), configured via either:
- Files `~/.config/attn/url` (e.g. `https://attn.example.com/api/items`) and `~/.config/attn/token` (`chmod 600`) — read automatically by `scripts/attn-send.sh`
- Or environment variables `ATTN_URL` and `ATTN_TOKEN`

If neither `ATTN_URL`/`ATTN_TOKEN` nor `~/.config/attn/{url,token}` exists, ask the user to click **Copy setup prompt** in **Agents** in their attn app and paste the prompt to you.

## When to send an item

Send an item when:
1. **Milestone / completion (`kind: "update"`)** — You finished a task, opened a PR, fixed a bug, or completed a long-running check.
2. **Decision / blocker (`kind: "question"`)** — You need a yes/no, approval, or choice from the user before continuing.

Do **not** spam minor intermediate tool steps. One crisp item per meaningful checkpoint.

## How to write a great item

- **`text`** *(required, ≤ 100 chars)*: Front-load the outcome or question. No fluff.
  - Good: `"Auth refactor done — 18/18 tests passing, PR #142 ready"`
  - Good: `"Deploy DB migration to prod now or wait for review?"`
  - Bad: `"Hi! Just wanted to let you know I finished working on the auth task."`
- **`context`** *(recommended, 2–5 short lines)*: Shown when the user long-presses the item on iOS or presses Space on desktop. Summarize what changed, current status, and what comes next so the user is instantly caught up.
- **`kind`**: `"update"` (default) or `"question"`.
- **`source`**: Short name of your surface/harness (e.g. `"t3-code"`, `"claude-code"`, `"codex"`, `"gemini"`, `"grok"`).
- **`project`**: Short repo or project name (e.g. `"billing-api"`).
- **`url`**: Direct link back to where you are working so tapping the item jumps straight there. Follow the surface link rules below so links work consistently on both macOS and iPhone.

## Canonical `url` Formats by Surface

**Rule of thumb:** Prefer an `https://` Universal Link when the surface has one (works on Desktop Web, Mobile Web, and opens the native iOS app automatically). Use the registered OS scheme when jumping to a native app session. **Never** send internal markdown-only schemes like `t3-thread://`.

| Surface | `source` | Recommended `url` |
|---|---|---|
| **T3 Code** | `t3-code` | `t3code://threads/<environmentId>/<threadId>` |
| **Claude Code (Web/Cloud)** | `claude-code` | `https://claude.ai/code/...` *(Universal Link)* |
| **Claude Desktop / Mobile** | `claude` | `https://claude.ai/chat/<chatId>` or `claude://claude.ai/chat/<chatId>` |
| **Codex** | `codex` | `https://chatgpt.com/codex/tasks/<taskId>` or GitHub PR URL |
| **Cursor / VS Code** | `cursor` / `vscode` | GitHub PR/branch URL (`https://github.com/...`) if mobile-friendly, or `cursor://file/<abs-path>` / `vscode://file/<abs-path>` |
| **Antigravity / OpenCode / Warp** | `antigravity` / `opencode` / `warp` | PR/deployment URL, or `antigravity://` / `opencode://` / `warp://` |
| **Grok / Any web agent** | `grok` | `https://grok.com/...` or PR/deployment URL |

## Send an item

### Option 1: Bundled helper script (recommended)

```bash
./scripts/attn-send.sh "Auth refactor done — 18/18 tests green, PR #142 open" \
  --kind update \
  --source claude-code \
  --project billing-api \
  --url "https://github.com/org/repo/pull/142" \
  --context "Extracted token rotation into AuthService.\n• 18/18 unit tests passing\n• Ready to merge once CI clears"
```

### Option 2: Direct HTTP `POST` (`curl`, works anywhere)

```bash
ATTN_URL="${ATTN_URL:-$(tr -d '[:space:]' < ~/.config/attn/url)}"
ATTN_TOKEN="${ATTN_TOKEN:-$(tr -d '[:space:]' < ~/.config/attn/token)}"
curl -sS -X POST "${ATTN_URL}" \
  -H "Authorization: Bearer ${ATTN_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"text":"Should I run prod migration now?","context":"Staging passed in 1.4s with zero locks.","kind":"question","source":"codex","project":"billing-api","url":"https://github.com/org/repo/pull/142"}'
```

## Reading back your own items

With **Standard** access (the default), your token can read back items it posted (for example to check if the user archived or replied to an item):

```bash
ATTN_BASE_URL="${ATTN_URL%/api/items}"
curl -sS "${ATTN_BASE_URL}/api/agent/items?status=open" \
  -H "Authorization: Bearer ${ATTN_TOKEN}"
```
