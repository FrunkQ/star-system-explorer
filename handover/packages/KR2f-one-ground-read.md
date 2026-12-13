# KR2f: a world's ground read once for the side globe and the main view, and shown in both at once

Track KR (kept results), thread "Build the one kept-results store", 9 Dec 2026, from Alex's question (9 Dec): opening
a planet, the side Globe drew first, the main panel stayed empty a while, then drew and the side one changed to match.

## What was happening (traced, headless Chromium, Sol first visit in True, Mars chosen)
- The kernel worked Mars's ground out once (the second ask was kept: 93 ms and 26 ms against 2.1 s and 0.6 s), but the
  page fetched it twice: the body card (`loadGround`) asked the session under the world's season key, the True store
  (`readTrueWorld`) under the campaign's date, so the session's one read per world missed. The second fetch queued
  behind another world's background ground read.
- The side globe drew the ground the moment it had it (the quick picture). The main view drew nothing new for the
  world until its clouds and air were read too, interleaved with the sky reads: side at about 16.8 s, main at about 28
  to 33 s. The side globe then took the main view's full picture (by design: one picture from the one store).

## What changed
- `readTrueWorld` takes the world's year (`year_s`) and asks the ground under the same season as `loadGround`: the
  session hands both the one read. The system chart, the body card's globe and the background warm-up pass it.
- `readTrueFace` calls an optional `ground` hook once the ground is laid; the system chart shows it in the main view at
  once, and the whole face (clouds, air) takes its place when read.

## Measured (same probe, after)
Mars's ground crosses from the kernel once. The main view and the side globe show it in the same frame, about 1.3 s
after the ground read lands; the full face follows when its clouds and air are read. Screens and the probe:
`sse4/handover-screens/KR2f-screens/` in project files.

## Checks
svelte-check clean; every UI unit test passes. No golden moved.
