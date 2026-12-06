#!/usr/bin/env bash
# Usage: ./gen.sh [count] [model]            -> next <count> unticked topics from topics.md (recommended)
#        ./gen.sh "custom topic or niche" [count] [model]
# Writes batch.json (array of scripts matching schema.json). One cheap Claude call per batch.
# Already-covered titles (covered.txt) are sent along so nothing repeats; used topics get ticked in topics.md.
set -euo pipefail
cd "$(dirname "$0")"

if [[ "${1:-}" =~ ^[0-9]+$ || -z "${1:-}" ]]; then
  COUNT="${1:-1}"; MODEL="${2:-sonnet}"
  mapfile -t TOPICS < <(grep -m "$COUNT" '^- \[ \]' topics.md | sed -E 's/^- \[ \] //; s/ — [0-9]+$//')
  [ "${#TOPICS[@]}" -gt 0 ] || { echo "No unticked topics left in topics.md" >&2; exit 1; }
  COUNT="${#TOPICS[@]}"
  ASK="Write $COUNT short-form video scripts (YouTube Shorts/TikTok), one per topic, in this order:
$(printf -- '- %s\n' "${TOPICS[@]}")"
else
  NICHE="$1"; COUNT="${2:-1}"; MODEL="${3:-sonnet}"; TOPICS=()
  ASK="Write $COUNT short-form video scripts (YouTube Shorts/TikTok) for: $NICHE.
Pick topics with the biggest possible audience: tools almost everyone uses (ChatGPT first) and pains almost everyone has (money, jobs, school, time), tied to the season when possible."
fi

COVERED=$(cat covered.txt 2>/dev/null || true)
PROMPT="$ASK
The channel is 'Shortcut Sam' (AI tips). Already covered, do NOT repeat these topics:
${COVERED:-none}
Follow this JSON Schema exactly:
$(cat schema.json)
Return exactly $COUNT items. Output ONLY the raw JSON array. No prose, no code fences."

# --tools "" : no tool use, so no file reads or extra turns (keeps tokens minimal)
claude -p --model "$MODEL" --tools "" --output-format json "$PROMPT" < /dev/null \
  | jq -r '.result' \
  | sed -e '/^```/d' \
  | jq '.' > batch.json

N=$(jq length batch.json)
BAD=$(jq '[.[] | select((.loop_line|ascii_downcase) == (.hook|ascii_downcase))] | length' batch.json)
echo "Wrote $N scripts to shorts/batch.json ($BAD with loop_line == hook)"
jq -r '.[] | "\(.id) \([.kicker,.hook,(.lines[]|if type=="object" then .text else . end),.loop_line] | join(" ") | split(" ") | length)"' batch.json \
  | awk '$2<198 {print "WARNING: "$1" has only "$2" words (needs 198+ for 60s)"}' >&2
[ "$N" -eq "$COUNT" ] || echo "WARNING: asked for $COUNT, got $N" >&2

# Record what was made, and tick the topics used.
jq -r '.[] | .title' batch.json >> covered.txt
for t in "${TOPICS[@]}"; do
  python3 - "$t" <<'EOF'
import sys, pathlib
p = pathlib.Path("topics.md"); t = sys.argv[1]
p.write_text("\n".join(l.replace("- [ ]", "- [x]", 1) if l.startswith("- [ ] " + t) else l for l in p.read_text().split("\n")))
EOF
done
