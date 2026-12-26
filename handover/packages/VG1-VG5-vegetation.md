# VG1 to VG5: vegetation (25 Dec 2026)

Thread "Build vegetation". Alex, 19 Dec 2026: "I think we have to take the hit and make vegetation. It won't necessarily
be green, depending on how life happens... a pretty flora and generator for now, which stands in until the life updates
in 4.1... we want to follow the older versions life colours"; "Some excellent procgen shader tricks for varied and
interesting vegetation. Scale to planet conditions"; fungi "Less common - different colour to break up". Design: the
jungle drop plan, section 4 (accepted that evening).

## What was built

- **VG1 pigments** (`sse-life/src/pigments.rs`, `life_pigments` in `packs/base-life`): seven pigments as absorption
  bands, scored by the light at the ground under three pressures, drawn per lineage; a stand's colour is a deep layer's.
  A world whose pigments are recorded keeps them: facts `life.pigment.*`, pinned for Earth in `packs/base-sol`.
- **VG2 living cover** (`sse-life/src/living.rs`, `sse-kernel/src/living.rs`, op `read_living_cover`): canopy closure,
  low cover, moisture and canopy height at every tile sample or named points, from the world's own climate, air, fire,
  slope and light; only where its history has land life (`suppose` asks what would grow). Statistics, the same for all.
- **VG3 tint and carpet**: `renderer/src/living-look.ts` lays the plants' colour and hidden share on the tiles for every
  view (globe, side globe, maps, way down, Land). Stains lie under plants, snow over them. Past the last drawn tree the
  ground's mesh rises to the canopy's height with crown-sized light and shade (`gpu-ground.ts`).
- **VG4 kinds** (`sse-life/src/plants.rs`): up to ten kinds a world: stem from buckling and storm wind under its gravity
  and air, crown shape from its star's height, layers from its light, leaf size from water, a lean on a locked world.
- **VG5 plants up close**: `ground-plants.ts` (which stands where, keyed to place), `plant-shapes.ts` (stem, limbs,
  sprays, tufts, rosettes, stalk and cap), `gpu-plants.ts` (instanced shapes that cast and take shadows, then cards
  drawn whole in the shader). Ultra: shapes to 110 m, cards to 2 km; high: 60 m, 1.2 km; basic tier and phones: tint
  and carpet only (Alex's yes to question 5). In a wood too thick for the tier's cards the carpet starts nearer.

- **The sums are blocks** (`packs/base-physics/formulas/life.json`, family `sse.life`, twelve of them: pigment band,
  photon spectrum, stand reflectance, photon harm, light slope, pigment score and chance, stem width, leaf layers,
  crown slimness, leaf length, low plants' height), so an edit in the block editor reaches every world's plants. Stem
  tissue, storm and drag are the stem block's own numbers; the rest are settings in `packs/base-life`.
- **On the way**: the cover's inputs moved from years to seconds and watts (`CoverInput`, `WaterSupply` evaporation);
  the kernel reads the light table through one door in `systems.rs`.

## How it was checked

- Kernel: `pigments_tests`, `plants_tests`, `living_tests` in sse-life and sse-kernel (the real Earth grows in Germany,
  Britain, Siberia and Borneo and not in the Sahara, Atacama, Gobi, Greenland or on Everest; a dead world carries
  nothing; neighbouring tiles and levels agree). `renderer/test/ground-plants.test.ts`: crowns close the share they are
  given, thinned woods close the same, the same place grows the same plant.
- In the program on software GL at the high tier; pictures in project files `sse4/handover-screens/VG-screens/`.
  Frame time on a real graphics card is NOT measured.

## Goldens

Area golden `living` is new (points only). `life-biosphere` and `life-signatures` moved on purpose: colours now come
from the pigment table. Core `contract.jsonl` unmoved.

## Known gaps

- The climate's rain is banded by latitude and dry inland, so the Amazon and Congo come out as grassland and India and
  Kansas dry. The cover follows the climate it is given; the fault is the climate's.
- Catalogued Earth reaches land life in about 9 to 11 of 16 universes, so in the others its ground is bare. Proposed:
  hold a catalogued world's history to what is seen there today.
- No wind sway (a view that never rests costs a phone its battery and the picture its resting sharpness).
- Wireframe and Chart carry the tint where they carry ground colour, and no plant marks.
- Trees past the near shadow picture (48 m fine, 384 m coarse) cast none on the ground; plants stop nobody.
