# SF1: ships with faces, a first look at a physics flow

Thread "Make ships into characters with faces", 27 Dec 2026. Alex, that day, 15:30: "we need this as the safe introduction to
physics flows... attaching an expression for xcetrian conditions ocurring in an efficient way to show the logic capability. A great
demo intro. we need the eyes as cartoon or maybe slightly realistic versions and something in between". Built on YD12a.

## How it works

- **Readings** (`packages/ui-contract/src/craft-mood.ts`): seven, all the kernel's own. A landing's come from its planned descent; in
  space, height, falling speed and whether it is docked.
- **The flow** is an ordinary one, in a pack (`store-packs/ships-with-faces`): eight one-line blocks make six feelings. It starts at a
  new start point, `craft.drawn` (`crates/sse-physics/src/starts.rs`).
- **The face**: the strongest feeling picks an expression by the pack's `ladders`. `packages/renderer/src/faces/`: `face-look.ts` paints
  it (cartoon, storybook, lifelike), `face-patch.ts` lays a sheet on the hull, `face-play.ts` blinks and eases. No texture, no change to
  the hull's shader, one draw a face, and a change of mood is a few numbers.
- **Cheap**: a craft is asked about only when a reading has moved enough to matter. A landing's 150 samples take 58 asks, once, before
  it is flown; in space a craft that nothing happens to is asked about once. Each mood is held 1.5 s so none flickers.
- **Only looks**: nothing is recorded, and the campaign's state hash does not move (tested).
- Falling base first, the face is on the heat shield, where the fire would hide any other; on a belly lander, on its belly while that glows.
- **Shipyard**, Paint and name: None, Cartoon, Storybook, Lifelike; on its sides or its nose; the colour of its eyes; try an expression.

- **From the face to its rule**: on the way down and once landed, the GM sees the name of the face ("Terrified. Why this face?"). One
  press opens the flow at the rule its strongest feeling comes from, with the readings of that moment (`whyFace`). Beside the rules
  is the face they give (`FlowFace.svelte`), drawn on the processor by the same few lines as on the hull. Change a number and the
  face changes at once, before anything is adopted. The numbers are written on the flow's nodes, so they can be typed where drawn.
- **Any flow can be tried on its own worked examples** (its tests), where no body here uses it: it used to say only "No body uses this
  flow yet". "Change its numbers" goes to the Edit desk (`ViewContext.toEdit`).
- **The walk**, "Ask a ship why it is frightened", is carried by the pack's `introduction`, so the start sheet offers it at the top
  once the pack is added: land on Mars, look from outside, press the face, try the worst of a fall from orbit, make it braver.
- The draft says "Follows" for a flow that starts at `craft.drawn` (`block_maker.rs`): the picture does read it. It said "Does not
  reach yet", which is true of the flows the kernel works directly.

The old plain capsule's landing on the sample Earth: asleep, uneasy, startled, scared, terrified, gritted teeth, straining, asleep under its
parachute, uneasy, overjoyed.

## Goldens

`tests/golden/areas/physics-creator.jsonl`, two lines: both print the whole list of start points, now one longer. `contract.jsonl` and
`packs/base-physics` are untouched.

## Joined with the ship work (28 Dec 2026)

Main took PR 1397 as one squashed commit, so this branch was replayed against a4248540, where it began. A ship's parts are read through
`everyPart`, so a craft built from a pack's own parts has somewhere to wear a face. A face is not drawn in infrared, which sees warmth and
not paint. Nor does a ship that has broken up keep one: it was painted across pieces that now go their own ways.

On the detailed default landers (DL1) the plain capsule is gone from the list, so the craft the app suggests wear faces: the Kittiwake one
each side of its nose, turned 40 degrees ahead (`ahead_deg`, new) so it reads both from the film's Outside camera and from dead ahead;
the Turnstone one on its cabin, over the hatch. A face on the slope of the Kittiwake's nose, as before, could hardly be seen.

## Filming it

`scripts/trailer/faces.mjs`. On Alex's PC (RTX 4070) at 1ae7d797, with the old capsule: every expression reads, and the landed happy face is clear now that a
shut eye is a painted lid. Three traps, all mended there:

- A visible Chrome window most likely flashed between two sizes at every picture on a scaled screen, so films run hidden.
- While shaders a moment needs are being built the app keeps its last picture up, so each moment is drawn until `sse.settled` says it is
  whole.
- The Moment slider's own steps are coarser than a picture of a slow shot, so the film sets it to take any value.

On main at 7181e853, with the Kittiwake (29 Dec 2026): the eyes read from the glowing belly to the ground. The picture jumped 45%
brighter 40 m up: the camera's meter took the engine flame's pool on the sunlit ground for a dark patch, because it counted the
flame's light without the sunlight already there. A light is now never counted as darker than the picture it falls in
(`ground-air.ts` `adaptedExposureView`), which mends every craft that lands under power by day.

## Known limits

- In space a craft feels no push: `ships_at` says how hard its engines burn as a share of full, not the acceleration. Its tanks read full
  there too, since the campaign keeps no count.
- A face shows in True (and in the Shipyard), not in Chart or Wireframe.
