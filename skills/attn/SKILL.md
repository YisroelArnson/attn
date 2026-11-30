---
name: attn
description: Send concise status updates or attention-needed questions to the user's attn queue so they can catch up at a glance and tap straight back into this agent session. Use whenever you finish a meaningful milestone, hit a blocker, or need a quick human decision.
---

# attn — Agent Attention Queue

Use `attn` to drop short, scannable updates or questions into the user's personal attention queue.

## Configuration

The user provides a write-only ingest endpoint via either:
- Environment variable `ATTN_URL` (e.g. `https://attn.example.com/api/in/<writeKey>`)
- File `~/.config/attn/url` (read automatically by `scripts/attn-send.sh`)

Optional: `ATTN_AGENT_READ_TOKEN` — only needed if you want to query back items previously sent for this project/session.

If neither `ATTN_URL` nor `~/.config/attn/url` exists, ask the user once for their write-only `ATTN_URL`.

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
- **`url`**: Direct link back to where you are working (e.g. T3 thread URL, Claude session link, GitHub PR URL, or deep link) so tapping the item jumps straight here.
- **`agentId`** *(optional)*: Your session/thread ID (useful for scoped read-back).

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
curl -sS -X POST "${ATTN_URL}" \
  -H "Content-Type: application/json" \
  -d '{"text":"Should I run prod migration now?","context":"Staging passed in 1.4s with zero locks.","kind":"question","source":"codex","project":"billing-api","url":"https://github.com/org/repo/pull/142"}'
```

## Optional: Scoped read-back (requires `ATTN_AGENT_READ_TOKEN`)

Only use if you need to inspect items previously posted for this specific project or session:

```bash
curl -sS "${ATTN_BASE_URL}/api/agent/items?project=billing-api" \
  -H "Authorization: Bearer ${ATTN_AGENT_READ_TOKEN}"
```
