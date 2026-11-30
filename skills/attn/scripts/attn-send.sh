#!/usr/bin/env bash
# Tiny zero-dependency helper to push an item to attn.
# Reads ATTN_URL (or ~/.config/attn/url) and optional ATTN_TOKEN (or ~/.config/attn/token).
# Usage:
#   ./attn-send.sh "Build green — PR #42 ready" \
#     --kind update \
#     --source claude-code \
#     --project my-app \
#     --url "https://github.com/org/repo/pull/42" \
#     --context "All 24 tests passed.\nNext: merge when approved."
set -euo pipefail

URL="${ATTN_URL:-}"
if [[ -z "$URL" && -f "$HOME/.config/attn/url" ]]; then
  URL="$(tr -d '[:space:]' < "$HOME/.config/attn/url")"
fi
if [[ -z "$URL" ]]; then
  echo "error: set ATTN_URL or write it to ~/.config/attn/url" >&2
  exit 1
fi

TOKEN="${ATTN_TOKEN:-}"
if [[ -z "$TOKEN" && -f "$HOME/.config/attn/token" ]]; then
  TOKEN="$(tr -d '[:space:]' < "$HOME/.config/attn/token")"
fi

TEXT="${1:-}"
if [[ -z "$TEXT" ]]; then
  echo "usage: attn-send.sh <text> [--context <text>] [--kind update|question] [--source <name>] [--project <name>] [--url <url>] [--agent-id <id>]" >&2
  exit 1
fi
shift

CONTEXT=""
KIND="update"
SOURCE=""
PROJECT=""
LINK=""
AGENT_ID=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --context|-c) CONTEXT="$2"; shift 2 ;;
    --kind|-k) KIND="$2"; shift 2 ;;
    --source|-s) SOURCE="$2"; shift 2 ;;
    --project|-p) PROJECT="$2"; shift 2 ;;
    --url|-u) LINK="$2"; shift 2 ;;
    --agent-id|-a) AGENT_ID="$2"; shift 2 ;;
    *) echo "unknown flag: $1" >&2; exit 1 ;;
  esac
done

PAYLOAD="$(
  ATTN_TEXT="$TEXT" \
  ATTN_CONTEXT="$CONTEXT" \
  ATTN_KIND="$KIND" \
  ATTN_SOURCE="$SOURCE" \
  ATTN_PROJECT="$PROJECT" \
  ATTN_LINK="$LINK" \
  ATTN_AGENT_ID="$AGENT_ID" \
  node -e '
    const body = { text: process.env.ATTN_TEXT, kind: process.env.ATTN_KIND || "update" };
    if (process.env.ATTN_CONTEXT) body.context = process.env.ATTN_CONTEXT.replace(/\\n/g, "\n");
    if (process.env.ATTN_SOURCE) body.source = process.env.ATTN_SOURCE;
    if (process.env.ATTN_PROJECT) body.project = process.env.ATTN_PROJECT;
    if (process.env.ATTN_LINK) body.url = process.env.ATTN_LINK;
    if (process.env.ATTN_AGENT_ID) body.agentId = process.env.ATTN_AGENT_ID;
    process.stdout.write(JSON.stringify(body));
  '
)"

AUTH_ARGS=()
if [[ -n "$TOKEN" ]]; then
  AUTH_ARGS=(-H "Authorization: Bearer $TOKEN")
fi

curl -sS --fail-with-body -X POST "$URL" \
  "${AUTH_ARGS[@]}" \
  -H "Content-Type: application/json" \
  -d "$PAYLOAD"
echo
