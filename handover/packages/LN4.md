# LN4: Take a postcard (one lens design)

## Part 1 (1 Dec 2026)

- `frontView(view, { lens, ev })` in `ui-contract/src/postcard.ts`: the look a postcard's front is drawn in. A True card
  keeps its own lens and band; a Wireframe or chart card carries none (those looks are illustrative, Alex 1 Dec); a
  lens passed in replaces the card's for this drawing only; the pose's stops ride on the view.
- `drawStill` and `stillBlocker` (shell `postcards/still.ts`) take an optional `lens` and draw through `frontView`, so
  the system view's still is made under the card's lens and stops, and the reference postcards can be compared under
  every lens without touching the card (agreed with the reference postcards thread).
- Tests: `ui-contract/test/front-view.test.ts`; postcards e2e passes.

Left: the framing record (aspect, aim offset) with the camera thread; the phone still with its progress line through
the visual flourish system; postcards standing in for bookmarks, with folders and Manage postcards.
