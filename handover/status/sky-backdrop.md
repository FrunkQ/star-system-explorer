# Status: the sky backdrop (the unbuilt half of Y5)

Owner thread: "Build the shared starfield backdrop" (Opus builder, from 2 Dec 2026; Alex: "go on the starfields - we worked it out"). The note was written by "Put the real starfield behind worlds" (Fable, design only).
Design: `design/SSE4-sky-backdrop-design.md`, **accepted 2 Dec 2026** (Alex's go-ahead to build it). It stands on the night sky note (`design/SSE4-night-sky-design.md`, accepted 21 Nov), which wins where they differ.

What it is, in one line: the kernel already knows the sky from any place and date (generated stars, glow, galaxies); this track gives every True view one shared copy of it, read once per place, as sharp points for bright stars and one small cube map for the rest.

Y5b built and the first half of Y5c (log `packages/Y5b.md`).

| Package | State | Needs |
|---|---|---|
| Y5b measure the sky reads, then one sky store that every view reads | built (log `packages/Y5b.md`); AC-ProArt and phone timings owed | nothing |
| Y5c stars behind every True view (the globe, stills, postcards); flux from the kernel's band magnitudes, two TypeScript sums retired | half built: one conversion from the kernel's magnitudes, the fade, the system frame; system True, Land, Window, black hole on the store. The globe screens and postcards wait on Alex (they draw on paper, not black space) | Y5b |
| Y5d the dome: the band, galaxies and nebulae in one shared cube map | next | Y5b |
| Y5e press a star or galaxy: card, Catalogue, Go there | after Y5d | Y5c |

Held elsewhere and drawn into the same store when they land: GZ7 (Local stars, waits on CC6), RW11 and RW12 (real stars, wait on CC6), TF4, Y9, Y6, Y4 part 3.
