#!/usr/bin/env bash
# Cloudflare Workers serve no single site file over 25 MiB: one past that builds green and then never deploys (it
# happened from 27 Nov to 2 Dec 2026). So any file but the players' kernel fails above 25 MiB. The kernel may pass it
# (Alex, 31 Dec 2026): the site's build then leaves it out and serves it from the bucket (scripts/keep-kernel.mjs), and
# this only warns. Warns from 21.5 MiB (Alex 17 Dec, after the KS1 trim
# took it to 20.74) so growth is seen early; the ranked trims are in handover/audits/kernel-trim-2026-12-16.md. Usage: scripts/check-kernel-size.sh path/to/x_bg.wasm [what it is called, default kernel]
set -euo pipefail
what="${2:-kernel}"
size=$(wc -c <"$1" | tr -d ' ') # wc, not stat -c: macOS stat takes other flags
limit=26214400 # 25 MiB, Cloudflare's per-file limit
warn=22544384  # 21.5 MiB
mib=$(awk "BEGIN { printf \"%.2f\", $size / 1048576 }")
if [ "$size" -gt "$limit" ] && [ "$what" = kernel ]; then
  echo "::warning file=$1::$what is $mib MiB, over Cloudflare's 25 MiB file limit: the site serves it from the bucket"
elif [ "$size" -gt "$limit" ]; then
  echo "::error file=$1::$what is $mib MiB, over Cloudflare's 25 MiB file limit: this build would not deploy"
  exit 1
elif [ "$size" -ge "$warn" ]; then
  echo "::warning file=$1::$what is $mib MiB, past the 21.5 MiB warning line, $(awk "BEGIN { printf \"%.2f\", ($limit - $size) / 1048576 }") MiB under Cloudflare's 25 MiB file limit"
else
  echo "$what is $mib MiB (Cloudflare's limit is 25 MiB)"
fi
