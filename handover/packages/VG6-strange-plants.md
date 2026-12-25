# VG6: plants that are not trees (25 Dec 2026)

Thread "Build vegetation". Alex, 25 Dec 2026 16:07 UTC: "we do need some more astract and alien looking plants too. crazy
sizes/shaped leaves different symmetries. if called earth we can defualt to this...:) or earthlike".

Reading taken: Earth and worlds much like it keep the plants of VG4 and VG5; the less like Earth a world is, the more of
its kinds are strange. Likeness decides, never the name: class and names are labels, so a user's desert world called
Earth gets what its own numbers ask for.

## What was built

- **How unlike Earth** (block `sse.life.unlike_earth`): gravity, the air's density, the light at the ground and its
  redness, each as a ratio to Earth's, and a star that never moves. 0 as Earth is, toward 1. The catalogued Earth reads
  0.08 or less, Titan and Mars (supposed alive) over 0.99. Below 0.15 nothing is strange; above, that share of kinds is.
- **Seven body plans** (`sse-life/src/plants.rs`): sails, a standing fan, a spiral ribbon, stacked dishes, globes on arms,
  nested hoops, tall ribbons. A world draws three of them. Each lineage has one symmetry, three-fold most often and up to
  eight, on all its kinds; a fan is flat. Leaves may be lobed or whole, parts may twist, heights and widths run to 2.5
  times either way. Rotters stay stalk and cap.
- **Shapes** (`renderer/src/plant-strange.ts`): a few great curved sheets each, the lighter ones for distance.
- **Far cards** (`renderer/src/plant-cards.ts`): a spiral has no crown outline to fill, so its own shape is drawn small once
  per world from eight ways round and from above, about 0.66 MB for three kinds, and lit as the card is drawn. Trees keep
  the outline the shader works.

- **A giant keeps its shape farther off**, in step with its height past 25 m, where its small picture would show its grain.

## A fault from VG5, fixed here

Plants drawn close up were in the wrong place, by the eye's own distance from the landing site, and slid along as it
moved. `gpu-ground.ts` takes the plants' shadow casters into a group of its own, so they lost the placing of the group they
were made in; they also stayed drawn in looks that have no plants. `gpu-plants.ts` now places and hides them itself. The
test that holds it fails on the old code with 0 of 203 plants standing still.

## Checked

- `plants_tests` (Earth and a near Earth have none, half-way worlds some, far ones nearly all; one symmetry a lineage),
  `living_tests` (Earth all branches, Titan mostly not, through the kernel's own climate), `ground-plants.test.ts` (every
  plan at extreme numbers stays its size, whole and lit; a fan is flat; far pictures hold the shape).
- An Earth wood drawn on software GL with and without the new plans, before the fix below: the same to the pixel.
- Pictures: project files `sse4/handover-screens/VG6-screens/`, from the renderer alone on made-up worlds, not from the app.

## Owed

- Frame time on a real graphics card. Far pictures take about 0.04 s once per world on a cloud core.
- Goldens: `tests/golden/areas/living.jsonl` moved on purpose (new fields, and the test worlds' kinds); epoch file
  `2026-12-25-strange-plants.md`.
