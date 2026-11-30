#!/usr/bin/env bash
# Usage: ./gen.sh "your niche" [count] [model]
# Writes batch.json (array of scripts matching schema.json). One cheap call per batch.
set -euo pipefail
cd "$(dirname "$0")"
NICHE="${1:?usage: ./gen.sh \"niche\" [count] [model]}"
COUNT="${2:-10}"
MODEL="${3:-sonnet}"

PROMPT="Write $COUNT short-form video scripts (YouTube Shorts/TikTok) for the niche: $NICHE.
Follow this JSON Schema exactly:
$(cat schema.json)
Return exactly $COUNT items, each a different tip. Output ONLY the raw JSON array. No prose, no code fences."

# --tools \"\" : no tool use, so no file reads or extra turns (keeps tokens minimal)
claude -p --model "$MODEL" --tools "" --output-format json "$PROMPT" < /dev/null \
  | jq -r '.result' \
  | sed -e '/^```/d' \
  | jq '.' > batch.json

N=$(jq length batch.json)
BAD=$(jq '[.[] | select((.loop_line|ascii_downcase) == (.hook|ascii_downcase))] | length' batch.json)
echo "Wrote $N scripts to shorts/batch.json ($BAD with loop_line == hook)"
jq -r '.[] | "\(.id) \([.kicker,.hook,(.lines[]|if type=="object" then .text else . end),.loop_line] | join(" ") | split(" ") | length)"' batch.json \
  | awk '$2<228 {print "WARNING: "$1" has only "$2" words (needs 228+ for 60s)"}' >&2
[ "$N" -eq "$COUNT" ] || echo "WARNING: asked for $COUNT, got $N" >&2
