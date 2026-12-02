# WP1 step one: one read of a world's ground for every screen

Design: `sse4/designs/SSE4-world-pictures-design.md` section 4 and package WP1 (accepted by Alex 1 Dec 2026).
Status: `handover/status/world-pictures.md`.

## What it does

`Session.surfaceTiles` (ui-contract `session.ts`) keeps each world's level-0 answer: the six tiles, the refusals and
the surface record. The key is branch, system and world, and each answer is filed under the state it was read from
(the kernel's state hash, and the pack stack's). Asks at the same moment share the read in flight. Any edit, a new
date or a new stack gives a new hash, so an old answer is never handed out. A refusal is not kept. The `GROUND_KEEP`
(8) most recently asked worlds are kept, about 110 MB at most as plain arrays: a starting figure until WP0 measures
it and WP2 sets a byte budget by device.

Every reader of a world's level-0 ground goes through `surfaceTiles`: the system view (`readTrueFace`), the panel
globe and Body screen (`loadSurface`), Sizes, Land, postcards and the class gallery (on a branch). So they now share
one read. Choosing a world the system view has just read no longer reads it again for the panel.

Measured in Node wasm on Sol: the Moon's first read took 7.4 s, a second ask 1 ms. A state hash costs 0.8 ms.

## Not yet

- The readers still keep their own derived copies: the panel's `cache` of grounded tiles, the system view's faces,
  Sizes' `kept`. WP2 folds them into the store's budget and drops kernel tiles once composed.
- The players' orbit view reads through the players' ground object, not the GM session. It is unchanged.

## Checks

`packages/ui-contract/test/globe.test.ts`: two asks while nothing changed get the same answer from one read, and an
edit reads the world again. `npm run ui:check`, `npm run ui:test`.
