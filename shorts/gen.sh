#!/usr/bin/env bash
# Usage: ./gen.sh "your niche" [count] [model]
# Writes batch.json (array of scripts matching schema.json). One cheap call per batch.
set -euo pipefail
cd "$(dirname "$0")"
NICHE="${1:?usage: ./gen.sh \"niche\" [count] [model]}"
COUNT="${2:-10}"
MODEL="${3:-haiku}"

PROMPT="Write $COUNT short-form video scripts (YouTube Shorts/TikTok) for the niche: $NICHE.
Follow this JSON Schema exactly:
$(cat schema.json)
Output ONLY the raw JSON array. No prose, no code fences."

# --tools \"\" : no tool use, so no file reads or extra turns (keeps tokens minimal)
claude -p --model "$MODEL" --tools "" --output-format json "$PROMPT" \
  | jq -r '.result' \
  | sed -e '/^```/d' \
  | jq '.' > batch.json

echo "Wrote $(jq length batch.json) scripts to shorts/batch.json"
