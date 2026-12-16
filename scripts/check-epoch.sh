#!/usr/bin/env bash
# The generator epoch rule (Alex 7 Dec 2026, launch review question 9): a change
# that moves or removes any existing golden line must raise the generator
# epoch, by adding one file to crates/sse-core/epochs/ (README there).
#   scripts/check-epoch.sh <base> [<head>]   (default head: HEAD)
# Adding new golden cases alone (new lines, new files) needs no raise: no
# existing answer moved. Epoch files are only ever added, never edited or
# deleted, so the epoch never goes down.
set -euo pipefail
cd "$(dirname "$0")/.."
base="${1:?usage: scripts/check-epoch.sh <base> [<head>]}"
head="${2:-HEAD}"
base=$(git merge-base "$base" "$head")

removed=0
moved=()
while IFS=$'\t' read -r add del path; do
  [ -z "${path:-}" ] && continue
  if [ "$del" = "-" ] || [ "$del" -gt 0 ]; then
    removed=$((removed + 1)); moved+=("$path")
  fi
done < <(git diff --numstat "$base" "$head" -- tests/golden)

bad=$(git diff --name-status "$base" "$head" -- crates/sse-core/epochs | grep -v '^A' | grep -v 'README.md$' || true)
if [ -n "$bad" ]; then
  echo "Epoch files are only ever added, never edited, renamed or deleted:"
  echo "$bad"
  exit 1
fi
added=$(git diff --name-only --diff-filter=A "$base" "$head" -- 'crates/sse-core/epochs/*.md' | grep -v 'README.md$' || true)

if [ "$removed" -gt 0 ] && [ -z "$added" ]; then
  echo "Existing golden answers moved in ${removed} file(s):"
  printf '  %s\n' "${moved[@]}"
  echo "so the generator epoch must rise: add one file crates/sse-core/epochs/<YYYY-MM-DD>-<slug>.md"
  echo "saying what moved and why (crates/sse-core/epochs/README.md)."
  exit 1
fi
if [ "$removed" -gt 0 ]; then
  echo "Golden answers moved in ${removed} file(s); epoch raised by: ${added//$'\n'/, }"
else
  echo "No existing golden answer moved; no epoch raise needed."
fi
