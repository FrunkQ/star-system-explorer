# Status: the sky backdrop (the unbuilt half of Y5)

Owner thread: "Put the real starfield behind worlds" (Fable, status and design only, 2 Dec 2026) for the note. No builder thread yet; proposed "Draw the sky behind every world" (Opus).
Design: `design/SSE4-sky-backdrop-design.md`, **proposed 2 Dec 2026**, not yet accepted by Alex. It stands on the night sky note (`design/SSE4-night-sky-design.md`, accepted 21 Nov), which wins where they differ.

What it is, in one line: the kernel already knows the sky from any place and date (generated stars, glow, galaxies); this track gives every True view one shared copy of it, read once per place, as sharp points for bright stars and one small cube map for the rest.

Nothing is built.

| Package | State | Needs |
|---|---|---|
| Y5b measure the sky reads, then one sky store that every view reads | proposed | nothing |
| Y5c stars behind every True view (the globe, stills, postcards); flux from the kernel's band magnitudes, two TypeScript sums retired | proposed | Y5b |
| Y5d the dome: the band, galaxies and nebulae in one shared cube map | proposed | Y5b |
| Y5e press a star or galaxy: card, Catalogue, Go there | proposed | Y5c |

Held elsewhere and drawn into the same store when they land: GZ7 (Local stars, waits on CC6), RW11 and RW12 (real stars, wait on CC6), TF4, Y9, Y6, Y4 part 3.
