# Status: draw each world once and reuse it (track WP)

Owner thread: "Draw each world once and reuse it" (Fable, design only, opened 1 Dec 2026) for the note. No builder yet; a builder adds its own rows here when the coordinator names it.
Design: `design/SSE4-world-pictures-design.md`, **PROPOSED 1 Dec 2026, not accepted**. Four questions for Alex in its section 9.
WP is a code only, never shown in the product.

What it is: one shared store of world pictures in memory that every screen draws from, in place of the seven
separate copies on main (system True, the panel globe and Body screen, Sizes, Land, the players' orbit view, the
finer tiles, the deep patch). Rough first, sharper by size on screen with no click, a byte budget by device, least
recently shown dropped first, nothing saved to disk. One relief rule for every True picture of a world. Asked by Alex
1 Dec 2026 after the panel globe of Mercury looked sharper than the main view (it is the same level-0 ground with
slopes drawn about ten times too steep under a fixed lamp).

| Package | State |
|---|---|
| WP0 measure reads, time and bytes kept (performance readout; AC-ProArt and Pixel reports) | proposed |
| WP1 the store; every ground reader through it, level 0 | proposed |
| WP2 budget and dropping; pictures at drawn size; finer tiles not kept after composing | proposed |
| WP3 rungs by size on screen for every world, on the flourish schedule (this is PQ0) | proposed; one builder with PQ0 |
| WP4 panel globe, map, Sizes and postcard front draw the same picture by one relief rule | proposed |
| WP5 cheaper asks: packed tiles, no whole-system resolve per ask, a picture kernel | proposed; kernel lane |
| WP6 level 0 pictures saved on the device behind a switch | not planned |

Found on the way, not yet told to their owners' status files:
- The panel globe's relief exaggeration (about 10.5 times, `BodyPicture.svelte` with `true-colour.json`) has no fudge row.
- `finer-tiles.ts` keeps every finer tile for the page's life: about 290 MB a chosen world by arithmetic, no device gate found.
- The kernel's `TileCache` (`sse-surface/src/atlas.rs`) is used only by its own test.
