# Status: draw each world once and reuse it (track WP)

Owner thread: "Draw each world once and reuse it" (Fable, design only, opened 1 Dec 2026) for the note. Builder: "Show sharp craters on every large world" (named by the coordinator 2 Dec 2026), which keeps the rows below.
Design: `design/SSE4-world-pictures-design.md`, **ACCEPTED by Alex 1 Dec 2026 10:18 UTC** (section 9A): yes to all four, with raised relief as a lens setting "like long exposure" (relief `true | raised` and an amount in the lens record, beside Exposure, True only; the one lens builder adds it, WP4 reads it).
WP is a code only, never shown in the product.

What it is: one shared store of world pictures in memory that every screen draws from, in place of the seven
separate copies on main (system True, the panel globe and Body screen, Sizes, Land, the players' orbit view, the
finer tiles, the deep patch). Rough first, sharper by size on screen with no click, a byte budget that scales with the device, least
recently shown dropped first; local disk only later, as a desktop cache (design 5A). One relief rule for every True picture of a world. Asked by Alex
1 Dec 2026 after the panel globe of Mercury looked sharper than the main view (it is the same level-0 ground with
slopes drawn about ten times too steep under a fixed lamp).

| Package | State |
|---|---|
| WP0 measure reads, time and bytes kept (performance readout; AC-ProArt and Pixel reports) | accepted, not started |
| WP1 the store; every ground reader through it, level 0 | step one built (`packages/WP1.md`): the session keeps each world's level-0 answer per universe state, so every reader shares one read (Moon: 7.4 s first read, 1 ms after, Node wasm); the readers' own copies go with WP2 |
| WP2 budget and dropping; pictures at drawn size; finer tiles not kept after composing | accepted, not started |
| WP3 rungs by size on screen for every world, on the flourish schedule (this is PQ0) | built for the system view as PQ0 (PR 893) and its follow-up (PR 924: worlds in view first, zoom earns a step); Sizes and the panel not yet |
| WP4 panel globe, map, Sizes and postcard front draw the same picture by one relief rule | part 1 merged (PR 917): true slopes in every True picture; one star light for panel and map in PR 924; part 2 (`packages/WP4b.md`): the panel globe is the system view's own True picture, from one shared store (`views/body/src/true-store.ts`) and the same renderer, under the real Sun with True's sky behind; then the card's map, Sizes and the background builder from the same store; postcard front not yet |
| WP5 cheaper asks: packed tiles, no whole-system resolve per ask, a picture kernel | accepted, not started; kernel lane |
| WP6 pictures kept on local disk, desktop only, a pure cache capped at 2 GB (design 5A) | accepted in principle; decided on WP0's and WP3's measured wait |
| WP7 world pictures drawn in the background, most used first; no press to draw (`packages/WP7.md`, thread "Draw world pictures in the background") | merged: background builder by use and device memory, oldest dropped, grey disc with progress while a chosen world draws |

Found on the way, not yet told to their owners' status files:
- The panel globe's relief exaggeration (about 10.5 times, `BodyPicture.svelte` with `true-colour.json`) has no fudge row.
- `finer-tiles.ts` keeps every finer tile for the page's life: about 290 MB a chosen world by arithmetic, no device gate found.
- The kernel's `TileCache` (`sse-surface/src/atlas.rs`) is used only by its own test.
