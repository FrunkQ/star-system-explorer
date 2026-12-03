#!/usr/bin/env bash
# Cloudflare Workers serve no single file over 25 MiB: a kernel past that builds green and then never deploys (it
# happened from 27 Nov to 2 Dec 2026). Fails above 25 MiB, and warns from 23 MiB so there is time to make room
# (moving built-in packs out of the kernel) before it bites. Usage: scripts/check-kernel-size.sh path/to/x_bg.wasm
set -euo pipefail
size=$(wc -c <"$1" | tr -d ' ') # wc, not stat -c: macOS stat takes other flags
limit=26214400 # 25 MiB, Cloudflare's per-file limit
warn=24117248  # 23 MiB
mib=$(awk "BEGIN { printf \"%.2f\", $size / 1048576 }")
if [ "$size" -gt "$limit" ]; then
  echo "::error file=$1::kernel is $mib MiB, over Cloudflare's 25 MiB file limit: this build would not deploy"
  exit 1
elif [ "$size" -ge "$warn" ]; then
  echo "::warning file=$1::kernel is $mib MiB, within 2 MiB of Cloudflare's 25 MiB file limit"
else
  echo "kernel is $mib MiB (Cloudflare's limit is 25 MiB)"
fi
