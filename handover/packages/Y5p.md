# Y5p: sky star reads in eight short parts, so an edit never waits behind one

Thread "Fix slow recompute after an edit", 5 Dec 2026, from the coordinator: `tests/ui/body-pictures.e2e.mjs:116`
("no own picture" within 10 s) failed on and off on main (f275b8b2). The edit was reported as a 4 s `set_value`.

## Measured (cloud container, headless Chromium, main f275b8b2)

- The edit itself is fast: `set_authored` took **1 ms** in the kernel. It waited in the kernel queue behind one
  `sky_from_here` read at magnitude 6.5 (the sky store's naked-eye step) that took **10 to 11 s**, sent as Earth's card
  opened its globe. The "4 s" was queue wait.
- The read is not newly slow: the same native read is 9.4 s on main from 2 Dec 06:00 (ea593a3a) and 10.1 s on
  f275b8b2. What changed is Y5g (2 Dec, 22:37 UTC, after that measure) and Y5h: the starry backdrop behind globes asks the
  sky store for its stars when a card's globe opens, so the 10 s read now lands just before a GM's edit.
- Where the 10 s goes (native, Sun's place, kestrel): the count-tree walk draws **142,624 systems** to keep **8,124
  stars** (7.9 s); dust and photometry 1.3 s. Class 5 alone draws 40,007 systems inside 275 pc (2.4 s). Inside the
  walk, keyed draws (SHA-256), `birth_cdf` per drawn cell, and stellar states. No exact cut found that is cheap: a
  star's own light bound before `complete` would drop dim primaries with bright companions the one read keeps.
- The session's picture queue (`#picture`) puts sky reads behind clicks and edits, but a read already running cannot be
  stopped: a 10 s read is a 10 s wait for whatever is asked next.

## What changed

- Kernel `sky_from_here` takes `part` (0 to 7): only the stars whose 10 pc cell's centre lies in that octant round the
  observer in the star grid (`Stars::octant_of`, `sky_walk_part`, `TreeWalk::cells_within_part`, which never walks a
  branch outside the octant). Pins go by their cell the same way. The eight parts together are exactly the one read's
  stars, each in one part. Stars only: refused with `galaxies` or `nebulae`. No `part`, no change (goldens untouched).
- The sky store asks every star step in `SKY_PARTS` (8) parts, one after another, each behind clicks and edits, and
  merges them brightest first (`mergeParts`, ties by address as the kernel does).
- In the page: each 6.5 part is 1.1 to 1.6 s (8 parts about 10.5 s in all, about the same as one read). The edit's
  `set_authored` now waits 0.5 to 1.1 s instead of up to 10 s; the walk's step took 4.4 to 5.2 s locally.

## Checks

- `sky_parts_tests.rs`: eight parts give the same stars, magnitudes and pin as one read, an absolute count; seen red
  with the pin filter removed (one star twice) and with the octant pruning on the wrong side (stars missing).
- `stars-behind.test.ts`: the merge's order and columns; the store tests now answer per part.
- `body-pictures.e2e.mjs` 3 of 3 locally; `aurora`, `black-hole`, `window`, `fresh` pass.

## Left over (not done here)

- The rest of that walk step (about 3 s locally) is the main thread compiling a WebGL pipeline for a transparent
  object in the main view right after the edit (`_renderTransparents` → `createRenderPipeline`), slow only in software
  WebGL. Not chased.
- `sky_glow` (about 5 s in wasm) and the nebula read (about 4.5 s native) are still one read each; they can be split
  the same way if a click is seen waiting behind them.
- The walk's own cost (most draws thrown away) is the speed plan's to cut (KR5 exact wins, KR4 worker kernels).
