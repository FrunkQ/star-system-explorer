# KR2c, first part: world pictures kept by what they are drawn from, the screen store, the door's stamp

Track KR (kept results). Design: `handover/design/SSE4-kept-results-design.md` section 3.6. Asked by the coordinator on
7 Dec 2026 from the finding of "Design one API to drive the app" (project files
`sse4/audits/drive-api-reads/middle-layer.md` section 4): about 25 screen caches of kernel answers, only 2 keyed on the
state they were read from, and `workspace.revision` bumped by hand at 38 places. The shape was agreed with that thread
(drive API design, project files `sse4/designs/SSE4-drive-api-design.md` sections 4.1, 4.2, 6.1). Built by the thread
"Build the one kept-results store".

This part fixes the stale pictures and adds the parts the rest builds on. It drops nothing a write did not touch, so
nothing gets slower. The second part (scopes per write in the op table, the hand bumps gone, the sky and the other
stores on the stamp) lands on the op-table thread's derive change.

## What it does

- **A picture key per world from the kernel.** A system read that asks with `picture_keys: true` (the session's
  does) gets each world's record with `kept: { picture }`. A plain read is unchanged, so no golden moves. The key is a hash of its Orbit atlas's key in the store (stage `surface.atlas`, the one ground atlas) (so its facts, settings, seed, snapped date and
  survey options), its surface record, and its own facts and those of every body it goes round. The same key means the
  same picture. An edit to Mars's radius moves Mars's key and leaves Earth's and Venus's alone (a mass edit rightly
moves its siblings' too: Mars's mass is in their orbit wobble, which their ground's ice ages read), and a day on the campaign's clock
  moves no key: the season stays the screen's to add (ground-season.ts) until the grain rows snap it in the kernel.
- **Screens keep pictures under it**, never under the world's address alone: the session's level-0 ground (it was the
  state hash, so any edit anywhere dropped every world), the Body view's surfaces and a giant's decks, True's looks
  (the old face shown until the new one lands, so no grey flash), finer tiles, the Surface screen's globes and the
  aurora plan. `ViewSession.pictureKey(system, body)` reads it from the kept system read.
- **`KeptStore`** (`ui-contract/src/kept-store.ts`): the one screen store. A key the screen names, the stamp it was
  read under, reads under way shared, a refusal not kept, one byte budget (picture-memory.ts). Giants' decks are on it;
  the rest move in the second part.
- **The door's stamp and asks in flight**: `Session.stamp()` (the stack hash and the door's era), `watch` (after each
  request that may write has finished), `asking` and `watchAsking` (for the drive API's `settled`).
- **Two kernel stages** asked by "Build on-planet navigation by map": `ground.site` (what a site holds, a region scan
  included: the map asks again on every return to a place; its record names the atlas and the register by their
  store keys, so a GM rename moves it) and `surface.caves` (the passages round a landing). Each
  names its survey by the survey's key in the store.

## Faults fixed

- The duplicated-systems review's stale picture (Mars's mass edited, its globe kept until reload) at the root: every
  picture reader now keys on what the world is drawn from, not on its address. On main 92d8353d the Edit desk's Globe
  screen already re-read Mars after the edit (another path bumps it), so the browser check shows the same picture
  before and after this package; the kernel test is the proof that the key moves.
- A giant's decks were never read again in a page's life, and were shared across postcard visits' kernels.
- True's looks and finer tiles were kept by system and world whatever was edited.

## Measured (headless Chromium, Solar System, `sse4/perf-probe/kr2c/` in project files)

Before (main 92d8353d): a Mars mass edit settles in 1.3 to 2.1 s (24 asks, 0.24 s of kernel time)  (the chart screen, which
draws no globe); a clock step settles in 0.7 s (8 asks, 25 to 34 ms of kernel time).

After: the same edit settles in 1.4 to 1.6 s (24 asks, 0.32 to 0.35 s of kernel time: the picture keys cost about
50 ms a system read); a clock step settles in 0.66 s (8 asks) and moves no picture key. No visible change.

Globe screen (`globe.mjs`): Mars set to 1 Earth mass in the Edit desk; both builds re-read the face (6 and 5 asks) and
draw the same. Screens in project files `sse4/handover-screens/KR2c-screens/`.

## Checks

- Kernel: `an_edit_moves_only_the_edited_worlds_picture_key` (with a clock step that moves nothing),
  `sites_and_caves_are_kept`; the KR2a tests still pass in check mode.
- UI: `kept-store.test.ts`; all 1,646 UI unit tests; `svelte-check` clean.
- No golden moved: the key comes only when asked (a first cut put it on every read and moved the core contract line
  for a formation system, the tags test and the core-steps test; all three pass now).
