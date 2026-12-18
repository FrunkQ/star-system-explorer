#!/usr/bin/env bash
# Side-by-side runner (CB3; Alex 17 Dec 2026: code blocks change only in a PR
# or a fork, "plus side-by-side"). Builds the kernel at a base ref and at the
# working tree, runs the same request files through both (`sse ask`), and
# prints a Markdown report of what moved (`scripts/side-by-side-diff.py`).
# For before-and-after on any physics change: a code block's new working, a
# block move, Kestrel Reach rebuilt by physics.
#
# Usage:
#   scripts/side-by-side.sh [--base REF] [--out DIR] [request files...]
#
#   --base REF   the "before" (default origin/main)
#   --out DIR    where the answers and report go (default a fresh mktemp dir,
#                never inside the repo)
#   files        contract request files (default: tests/contract/requests.json
#                and every tests/contract/areas/*.json)
#
# Numbers and records only; pictures need the PC's GPU (handover START-HERE,
# "The PC GPU check"). The base is built in its own git worktree and target
# directory, so the working tree is never touched. Slow the first time (two
# release builds of the kernel); later runs reuse both builds.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd)
BASE=origin/main
OUT=""
FILES=()
while [ $# -gt 0 ]; do
  case "$1" in
    --base) BASE="$2"; shift 2 ;;
    --out) OUT="$2"; shift 2 ;;
    -h|--help) sed -n '2,22p' "$0"; exit 0 ;;
    *) FILES+=("$1"); shift ;;
  esac
done
if [ ${#FILES[@]} -eq 0 ]; then
  FILES=(tests/contract/requests.json tests/contract/areas/*.json)
fi
OUT=${OUT:-$(mktemp -d -t side-by-side.XXXXXX)}
mkdir -p "$OUT/base" "$OUT/head"
case "$OUT" in "$ROOT"/*) echo "--out must be outside the repo" >&2; exit 2 ;; esac

SHA=$(git rev-parse --verify "$BASE^{commit}")
WT="${TMPDIR:-/tmp}/sse-side-by-side-base"
if [ -d "$WT" ]; then
  git -C "$WT" checkout -q --detach "$SHA"
else
  git worktree add -q --detach "$WT" "$SHA"
fi
echo "base $BASE ($SHA), head the working tree; answers in $OUT" >&2
(cd "$WT" && CARGO_TARGET_DIR="$ROOT/target/side-by-side-base" cargo build -q --release -p sse-cli)
cargo build -q --release -p sse-cli
BASE_SSE="$ROOT/target/side-by-side-base/release/sse"
HEAD_SSE="$ROOT/target/release/sse"

REPORT="$OUT/report.md"
{
  echo "# Side by side: $BASE (${SHA:0:8}) against the working tree"
  echo
} > "$REPORT"
MOVED=0
for f in "${FILES[@]}"; do
  name=$(basename "$f" .json)
  [ "$f" = tests/contract/requests.json ] && name=core
  # Each build reads its own copy of the request file and packs: a request
  # file the head adds is run on the base too only if the base has it.
  if [ -f "$WT/$f" ]; then
    (cd "$WT" && "$BASE_SSE" ask "$f") > "$OUT/base/$name.jsonl"
  else
    : > "$OUT/base/$name.jsonl"
  fi
  "$HEAD_SSE" ask "$f" > "$OUT/head/$name.jsonl"
  python3 scripts/side-by-side-diff.py "$OUT/base/$name.jsonl" "$OUT/head/$name.jsonl" --name "$name" >> "$REPORT"
  echo >> "$REPORT"
  cmp -s "$OUT/base/$name.jsonl" "$OUT/head/$name.jsonl" || MOVED=$((MOVED + 1))
done
echo "$MOVED of ${#FILES[@]} request files moved; report: $REPORT" >&2
cat "$REPORT"
