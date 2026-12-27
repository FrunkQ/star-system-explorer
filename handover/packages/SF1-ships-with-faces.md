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

A capsule's landing on the sample Earth: asleep, uneasy, startled, scared, terrified, gritted teeth, straining, asleep under its
parachute, uneasy, overjoyed.

## Goldens

`tests/golden/areas/physics-creator.jsonl`, two lines: both print the whole list of start points, now one longer. `contract.jsonl` and
`packs/base-physics` are untouched.

## Meets other work

- "Make Apollo and historic craft look real" reads parts kept in a pack's own files through a new `everyPart` (assembly.ts). A face in
  space must read a ship's parts through it too, or a Saturn V has nowhere to wear one there.
- "Show ship engines burning in space" (`burn`): with it, the weight felt under thrust can be read in space. Until then it reads 0, and
  its tanks read full, in space.

## Known limits

- A belly lander's nose face is hard to see from the film's Outside camera once its belly has cooled.
- A face shows in True (and in the Shipyard), not in Chart or Wireframe.
- Not yet seen on the PC's own graphics card.
