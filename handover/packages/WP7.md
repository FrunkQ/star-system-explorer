# WP7: world pictures drawn in the background, most used first

Asked by Alex, 2 Dec 2026 16:45 UTC, after KR5 made a world's ground about 3.5 times faster: "we can probably start at
the 'most used' planets and render each in the background - they may not notice. We dont want the click to make image -
it should be there... automagically. IF you have not drawn the selected world - then flip to render it and use that
space to show progress until you can paint the grey blob on the main map and swap in the real texture."

Design: `design/SSE4-world-pictures-design.md` (store, budgets by device, "oldest visited world gets dumped"). Status
rows are the WP owner's (`status/world-pictures.md`); this package adds row WP7.

## What it does

- **A background builder** (`views/body/src/warm-worlds.ts`, started from `shell/src/App.svelte`). Once a system is open
  and the page has been quiet for `IDLE_MS` (finer-tiles.ts `mayReadAhead`: also held back on a hot device, data saver,
  Light quality or a slow measured device), its worlds' pictures are built one at a time through the card's own
  `loadSurface` (ground, stains, air), in any view, not only True. One world at a time, so a world chosen meanwhile
  waits at most for the half-world read under way (the session's picture queue already puts clicks and edits first).
- **Most used first.** The order (`warmOrder`): the chosen world, then the worlds this browser has chosen most (a count
  kept in local storage, `sse4.world-use`, counted when a world stays chosen a second; a private window starts from
  nothing), then planets before moons, nearest the star first, a moon by its planet's place. The system view's True
  reader uses the same order for worlds off screen.
- **How many, by device** (`warmCount`, from `navigator.deviceMemory`): 4 worlds at 2 GB or unknown, 6 at 4 GB, 12 at
  8 GB, 24 above. At about 15 MB a world as the card keeps it, that sits inside the design's 96 MB / 256 MB / 1 GB
  budgets. The session keeps that many worlds' raw ground plus two (`keepGround`); the card's kept pictures share the
  raw tiles' arrays, so a warmed world is held once.
- **Oldest dropped.** The card's two caches in `surface.ts` (`loadSurface`, `loadGround`) never dropped anything before;
  they are now least recently shown first, capped at the warm count plus six (`keepSurfaces`).
- **No click.** The card's "Draw X's surface" button and its 1.2 s dwell are gone. A chosen world not yet drawn is drawn
  after 250 ms (long enough that stepping through worlds with the keys does not queue a drawing for each), and its
  space shows a grey disc with "Drawing X", the stage ("Waiting its turn", "Ground half built", "Colouring the ground")
  and a bar, from the session's new `groundStage`, until the globe swaps in. The main map in True already paints a
  plain disc until a world's face arrives.

## Checks

- `tests/ui/warm-worlds.test.ts`: the order (never chosen; chosen and most chosen, per system), the counts in storage
  and their cap, blocked storage, the device counts, one world at a time and nothing drawn twice, only the chosen world
  while the page is busy and a stop between worlds, and the least recently shown dropped first. Each gate was seen red
  with its code removed (the busy gate, the counts in the order, the touch on a hit, the cap).
- `packages/ui-contract/test/ground-stage.test.ts`: `groundStage` says waiting for the first half's ask and half for the
  second, nothing before or after (Node wasm, sample Sol).
- `tests/ui/body-pictures.e2e.mjs` follows the new direction: no button to press.

## Not done

- Packed tiles on the client (KR5's `packed: true` plus `unpackTile`): would shrink each read's text; left to the
  speed track (WP5) so it lands once.
- The Body screen's own "Building the surface..." line does not show stages yet.
- The players' orbit view reads through the players' ground object and is not warmed.

## Follow-up, 3 Dec: the walk's "cut it open" step

Main's walk failed at "cut it open" (waiting 20 s for "Earth: cutaway") from PR 950 (Y5h) on. Timed on one core, the
Body screen's black space read its whole sky on the kernel's one queue: stars to 4 and 6.5 (about 10 s each), then the
glow (6 to 8 s) and the galaxies, each in its turn, so the cutaway's world stack waited behind about 30 s of sky. The
step passed at 18 to 19.5 s on a good run, and missed the wait on a slow one.

- The sky store's reads (stars, glow, galaxies) are pictures now: they ask with `behind: true`, and the session runs
  them through its picture queue, behind every click and edit, like a world's ground. A press waits for one sky read at
  most.
- A place no view listens for any more reads no further step and no dome: a closed screen stops its sky, and the next
  view that asks picks up from what is kept.
- Measured after, one core, two runs: "cut it open" 7.5 s (was 18 to 19.5 s); whole walk green both times.
- Checks: `packages/ui-contract/test/sky-behind.test.ts` (a behind read goes after a plain ask made later, and `behind`
  never reaches the kernel) and the new stop case in `packages/renderer/test/sky-dome.test.ts`; both seen red with the
  change removed.
- Tests that hold a Node kernel (`packages/ui-contract/test/node-kernel.ts`, used by 78 test files): a worker holds the
  test process open only while it owes an answer, so a test that throws while holding one fails at once instead of
  leaving Node waiting until CI's 6-hour limit (small-shape.test.ts on PR 932). No test changes: a `finally` in each
  would miss the next one written without it. Seen: a throwing probe hung past 30 s before, failed in 0.7 s after; a
  first try with a file-wide `after` hook cancelled ship-abilities (its kernel starts inside `before`), so not that.
