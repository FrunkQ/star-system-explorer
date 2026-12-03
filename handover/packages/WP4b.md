# WP4 part 2: the side Globe is the main view's picture

Design: `sse4/designs/SSE4-world-pictures-design.md` ("one picture, drawn once"), package WP4. Thread "Show sharp
craters on every large world".

Alex, 2 Dec, with Callisto in True: the card globe and the main view "should be identical... we are duplicating some
work". Cause: two drawing paths. The system view's True drew composed faces (finer ground laid on by PQ0, clouds, air,
spin's flattening) through `gpu.ts` under the real Sun; the card built its own mesh from the level-0 tiles with
`runtime.ts`/`gpu-globe.ts`, its own lamp and its own sky painted on a 2D canvas behind.

What changes:
- **One store** (`views/body/src/true-store.ts`). The faces, plumes, notes and air the system chart kept in its own
  module maps now live in one module both views import. `readTrueWorld` reads a world's look once (face, plumes, shape,
  seas' glint, finer ground already read laid on); concurrent asks share the read and a world already kept is never read
  again. Each map tells its watchers when an entry changes (`onTrue`), so a finer ground laid on in the main view shows
  on the card too. The chart's first-face loop calls it, with hooks for its season and stirred-still bookkeeping.
- **One renderer** (`views/body/src/TrueGlobe.svelte`). The card's globe is one item through `trueLook` and `gpu.ts`,
  in the system's own frame: the world's axes from the scene, lit from where its star really is, its rings framed
  whole, a locked moon stretched toward its host, its own lump when small, and True's sky behind it (stars, band and
  galaxies from the one sky store, drawn by the GPU, so they no longer show through the night side). At rest eight
  jittered frames sharpen it, as True's finish does.
- **The card** (`BodyPicture.svelte`). A world the main view has read shows its True globe at once; otherwise the card
  reads its look into the store once its ground is in hand, the ground-only globe standing in meanwhile. A device with
  no GPU for True keeps the old globe. The map tab is unchanged.

Not in this part: the map, Sizes and postcard front from the same store; the background builder (WP7) warming the True
store as well as the card's ground.

## Part 2b: the map, Sizes and the background builder from the same store

Asked 3 Dec, after part 2 merged (PR 962): the follow-ups as one PR.

- **The card's map** is laid from the store: the ground under any clouds, flattened from the very cube faces True
  wears (`texture-ladder.ts` `facesEquirect`, 512 across), so its colours are the measured ground and stains the globe
  shows, finer tiles and all; a giant's map is its cloud decks. Test `packages/renderer/test/faces-map.test.ts` (the
  map the same way round as True's own flat picture; seen red with the poles swapped).
- **Sizes** (`compare/Lineup3D.svelte`) reads its True faces, flattening, locked moons' axes and giants' winds from the
  store instead of its own module maps, so a world read by any view is never read again by Sizes. A giant carried by
  its winds each frame is carried on a 256-across copy of the store's face (box-averaged once), as before.
- **The background builder** (`warm-worlds.ts`, WP7) reads each warmed world's True look into the store after its
  ground, so a card's globe and map are drawn before the card is opened. A world whose look cannot be read is not
  asked again that page. `tests/ui/warm-worlds.test.ts` checks each warmed world's look is asked (seen red without it).
- Found on the way: the card's aurora, decks and lump reads checked the card's props when they landed, and those
  getters throw once the card's subject has gone (a page error on stepping between worlds after a tab switch). They
  now check the card's own record of the world it shows.
- Fixed after 2b merged (PR 965): Sizes carried a giant on a 256-across copy of the store's 1024-across face but with
  the full-size winds, and `flowFace` leaves a face whose size differs from its winds' where it is, so Sizes' giants
  stopped sliding. `flowAtWidth` (true-air.ts) now shrinks the face and its winds together. Test
  `packages/renderer/test/flow-width.test.ts` (the bands slide; a face shrunk without its winds does not).
