# SSE4: the ground up close (track GU)

Design note, 5 Dec 2026. Thread "Design the ground up close" (Fable). Design only, no code. Read against main at
9bd0f9cd. It enters the repo as `handover/design/SSE4-ground-up-close-design.md` with the first code that builds it
(status file `handover/status/ground-up-close.md`).

Alex's brief (5 Dec, two messages): at ground level, take the broad brushstrokes already worked out and riff on them
with efficient GPU techniques, a simple deterministic "roughening" down to human scale; ready to layer on biomes,
which set the palette; real physics for how it looks through the air and the light; aim near SpaceEngine if possible.
Then: lava caves exist, so do we have limestone caves and karst; what other land features can the physics we already
have generate (wind, water, sun, tectonics, run-off); "a tricky multilayered rendering problem with layers of
resolvable detail in alien regimes"; passing cloud and filtered shadows should be reusable on gas giant layers.

**ACCEPTED by Alex, 5 Dec 2026 22:48 UTC** ("All sounds good", cmsg_01GfHXPYo5jriztTyorb19BHJcL1G2ALXZwhTQDeRKXuji,
in answer to "I recommend yes to each" of the seven open questions and the offer to add landing marks). Read as
yes to questions 1, 2, 3, 5, 6, 7 and 8 as recommended; question 4 he had answered himself (life is a tint and a
plain bush in 4.0, shape in 4.1). Builders may take GU1, GU2 and GU3 now.

Honest state of this note: nothing here is measured. Every cost and size is an estimate to be measured by the first
package. SpaceEngine is closed source; what is said of it comes from its own developer posts (2011, 2017) and its
release notes. Citations marked (check) must go through `scripts/citations.py` before a block quotes them.

---

## 1. Short answers

1. **Yes, this is one design, and it is mostly joining things we already have.** The kernel knows the land to about
   80 m, with its material, age, slope, wetness, rivers, dust, snow and wind. The detail ladder (VP6) already has the
   rule for drawing finer than the facts. What is missing is the middle: a short list of numbers per place saying
   what the ground is *like* below 80 m, and a GPU step that turns those numbers into ground you can stand on.
2. **The mechanism is one chain with three links.** Facts (kernel tiles), then **ground character** (new: a few
   statistics per tile sample, worked out by the kernel from causes), then **drawn ground** (GPU, keyed to place,
   from 80 m down to about 2 cm). The same chain serves Land, the free camera flying low, and postcards.
3. **Landforms are one table of choices, not more simulation.** Each row says where a feature can be (ranges on
   the broad height and geology), how many, how big (capped by what the rock holds under this gravity) and which
   of a dozen shared shapes it is. Features are placed by a keyed draw. Big ones are stamped into the kernel's
   height as facts; small ones are drawn. Rows read the land the larger rows made, so cliffs get scree and scree
   gets fans without anyone writing that. Volcanoes, cliffs, mesas, dunes and karst are all just rows (section 4).
4. **Biomes set the palette, physics sets the colour.** A place's cover (bare rock, dust, ice, mat, canopy) picks the
   ground's materials and structure; the colour always comes from measured reflectance through the one lens, under
   this star's light and this air. No painted textures.
5. **Light and air are one shared model.** Land moves onto the same sky tables System True uses, with dust and haze
   from the weather added. Mars's tan midday sky and blue sunset then fall out with nothing typed for Mars. Cloud
   shadows are one "what is between here and the sun" lookup, used the same way on the ground, on a giant's lower
   decks, under rings and in eclipses.
6. **How close to SpaceEngine?** On a desktop with WebGPU: for bare worlds (most worlds) I expect the same class of
   picture standing still, and close to it moving. Phones get a textured ground and a true sky at 30 frames a
   second, no fields of rocks, and sharpen when the view rests. Where we should beat it: SpaceEngine's ground is
   detail textures over noise; ours has a reason for every rock field, and real rocks as shapes.

---

## 2. Where we are today

- Land works end to end, but in True you stand on a smooth plain of one colour (see
  `sse4/handover-screens/E2E-screens/mars-ground-true-midday.jpg`).
- The kernel's tiles carry, per sample: height, material (9 kinds), cover (5), slope, surface age, albedo, river
  flow, wetness, deposit, structure, space weathering, snow share, dust mantle share, top-layer ice colour. The
  renderer adds measured ground colour (`ground_rgb`).
- Below the kernel's spacing, `surface-patch.ts decoration()` adds four octaves of value noise, capped at 5% of the
  spacing, on a 401 point mesh over 4 km. That is the whole of "below the floor" today.
- The ground shader is Lambert, lit by the sun through a closed-form single Rayleigh sky. No aerosols, no shadows,
  no material.
- The detail ladder has `ground.roughness` and `ground.craters` declared and unused. VP3 part 4's "ground roughness
  from the ladder below the fact floor" is listed next. The visual polish design 5.13 lists the right items.
- Lava tubes are real: an envelope per lava field, passages placed at a site by a keyed grid, openings cut into the
  walk patch (`tubes.rs`, `caves.rs`). Rock layers (S9) are designed and unbuilt, so nothing knows what is soluble.
- Living cover: `sse-life cover.rs` works out cover and biome per region (closure, canopy height, production). It
  does not reach the tiles.

---

## 3. The chain

```
kernel tiles (facts)          height, material, age, slope, wetness, flow, dust, snow, wind      to ~80 m (10 m at a site)
   |
ground character (facts)      a few statistics per sample: how rough, how rocky, what bedforms,   same grid as the tiles
   |                          what cracks, how deep the loose layer, what covers it
drawn ground (drawn from      height, normal, material mix, rocks: made on the GPU, keyed to     ~80 m down to ~2 cm
the numbers)                  place, from the two layers above
   |
light and air (facts and      sun, sky, dust, cloud shadow, aerial perspective, the lens          every pixel
camera)
```

Rules that hold for the whole chain (they restate standing rules, applied here):

- **Statistics are facts; the particular pebble is not.** "18% of this ground is covered by rocks, mostly under
  30 cm" is a kernel value: it is on the card, Explain can answer why, and a landing verdict may read it. Which
  rock is where is drawn. Nothing in play reads the drawn ground.
- **Keyed to place by integers.** Every drawn thing is seeded from the body's address and its own cell number on the
  cube face at its level (whole numbers, hashed with whole-number arithmetic that the shader and the processor both
  run exactly). So every seat sees the same rock in the same place, it is there again tomorrow, and it is there from
  whichever direction you walked up. Only the smoothing between cells may differ by a hair between graphics cards.
- **Never moves a fact.** Detail added below a level averages to zero over that level's sample, so the drawn ground
  read back at 80 m is the kernel's ground.
- **A missing number draws nothing.** No wind figures, no ripples. The HUD's detail line says so.
- **One line on the HUD:** "Ground is the kernel's to 81 m. Finer is drawn from its age, rock and wind."
- **Old ground keeps its rocks; renewed ground gets new ones.** The seed includes the era in which the kernel says
  that ground was last renewed, so ageing a world past a lava flood redraws that plain and leaves the highlands be.

### 3.1 Ground character (the new kernel product)

A small set of numbers per tile sample, each from a physics block, each editable, each switched on by the state of
the place and never by the kind of world. First list (the builder trims to what the drawing uses):

| Number | What it says | Comes from (already in the kernel unless marked) |
|---|---|---|
| Roughness at the floor, and its slope with size | how bumpy at 80 m, and how fast bumps shrink with size (a rough-to-smooth exponent) | site roughness (`site.rs`), material, surface age; fresh lava and chaos ice are rough at every size, old dusted plains are smooth |
| Loose layer depth | regolith, soil, dust, sand or snow over bedrock | impact gardening by age on airless ground; weathering rate by climate and wetness; dust mantle share; snow |
| Rock abundance and largest block | share of ground covered by rocks, and the size law's top | distance and age of craters (ejecta is blocky, then gardening and wind wear it down); lava age; slope (talus below cliffs); river and ice deposits; burial by the dust mantle |
| Small crater density | craters below the floor, continuing the kernel's own size law | surface age and air (a thick air stops small impactors; wind and water erase) |
| Bedform kind, wavelength, direction | ripples, dunes, sastrugi, none | loose grains present, the near-ground wind (W10) against the saltation threshold for this air and gravity |
| Crack and polygon scale | cooling joints, drying mud, frost polygons, ice shell cracks | lava cooling; wet then dry cycles; ground ice with a large yearly temperature swing; tidal strain |
| Grain size | dust, sand, gravel, cobble | what laid it down (wind sorts fine, rivers sort by slope, impacts do not sort) |
| Sun-shaping | daily temperature swing at the skin, and whether ice sublimates | the climate's day and night figures, air pressure, ice at the surface |
| Channel density below the floor | gullies and rills finer than the river layer | the flow layer's drainage, slope, rain rate, how erodible the top layer is |

These are closed sums per sample from layers that already exist: cheap, no iteration. They ride a separate read
(`read_ground_character` for the tiles of a site or patch, packed like KR5), so no existing tile hash or core golden
line moves; its own area golden only. Each block's stand-in constants get a fudge row.

### 3.2 The drawn ground: a clipmap of baked levels

How the roughening is done. I looked at three ways:

| Way | For | Against |
|---|---|---|
| Noise evaluated per pixel in the ground shader (the ladder as it stands) | simplest; nothing to store | cannot move the mesh, so no silhouettes and no parallax; cost climbs with every octave on every pixel every frame |
| A whole-planet quadtree of generated textures (SpaceEngine, Proland) | proven; streams from orbit to ground | heavy machinery; we already have the kernel's tiles, the texture ladder and the deep patch doing this above the floor |
| **A clipmap round the eye, baked level by level (recommended)** | small and fixed in size; made once and kept; moves the real mesh; works on both back ends | covers only the neighbourhood of the eye (which is all that is ever below the floor) |

The recommended shape:

- About twelve nested square levels centred on the eye, each 256 by 256 samples, each half the spacing of the one
  above: from the kernel's spacing (80 m, or 10 m at a site) down to about 2 cm. The outermost covers 20 km, the
  innermost 5 m. Each level is three small textures (height; normal and occlusion; material mix). All twelve come to
  about 10 MB, 40 MB at 512. That is the whole memory cost of the ground: few, small, shared.
- Each level is **baked from the one above**: smooth the parent up to twice the size, then add that level's detail.
  A bake is one cheap draw into a texture, so it runs on WebGL2 as well as WebGPU. As the eye moves, only the
  newly uncovered strip of each level is baked. Estimated cost while walking: under 1 ms a frame; first fill well
  under a tenth of a second. Never worked out twice: a level is kept until the eye leaves it.
- The detail a level adds is the detail ladder's rungs, baked instead of evaluated per pixel: the ladder still
  decides which layers exist, binds each to its ground character number and fades it in. New ladder layers beside
  `ground.roughness` and `ground.craters`: `ground.bedforms`, `ground.cracks`, `ground.rills`, `ground.rocks`.
- **The cheap tricks that make noise look like land**, each a named fudge with what would replace it:
  - *Slope-damped detail*: fine bumps are added less where the ground is already steep. Plain fractal noise looks
    like crumpled paper; this one rule gives worn ridges and smooth valley floors with no erosion run.
  - *Angle of repose*: where the top layer is loose, one or two relaxing passes per level stop slopes above the
    material's repose angle (a real number per material). Scree fans and soft dune faces follow.
  - *Fill the hollows*: loose fine material (dust, sand, snow) is laid thicker in hollows and thinner on crests by
    the level's own curvature, up to the kernel's share for that place. Bedrock shows on knobs, drifts lie in lees.
  - *Direction*: ripples and dunes run across the kernel's wind; rills run down the kernel's slope; cracks follow
    the stress or cooling direction. Asymmetric dune faces (gentle to windward, repose angle to lee) are one line.
  - *Stamped craters*: a cell noise places bowl-and-rim profiles whose count per size continues the kernel's law,
    softened by age.
- **The mesh** is the classic clipmap grid (rings of the same small grid at each level, moved with the eye), lifted
  by the height textures in the vertex stage. No tessellation stage is needed (WebGPU has none): the grid *is* the
  tessellation, finest under the eye. Camera-relative positions keep it steady at planet scale.
- **Dense geometry is cheap in memory here** (Alex, 5 Dec 22:31: reasonably complex tessellated geometry should be
  possible without blowing memory limits). It is, because one small grid is stored once and drawn again for every
  level; the shape lives in the height textures already counted above. A 255 by 255 grid is under 2 MB and, drawn
  for twelve levels, gives about 1.5 million triangles of real relief. Rocks are the same trade: a dozen shapes at
  three levels of detail are about 1 MB, and each placed rock costs 16 bytes, so 100,000 rocks are 1.6 MB. Memory
  is not the limit on geometry; frame time is. Starting settings (to be measured): 1.5 million ground triangles on
  U, 0.6 million on H, 0.15 million on B and phones.
- **Walking** follows the drawn ground: the processor runs the same whole-number noise for the one point under the
  eye (the ladder's noises are already written once for both). Reach, slope verdicts and hazards stay the kernel's.
- **It replaces** `decoration()` and the two fixed meshes in Land. Above the floor nothing changes: the kernel's
  tiles feed the top levels exactly as the patch does now.

### 3.3 Rocks, boulders and outcrops

One scatter mechanism for anything that stands on the ground: rocks first, later ice blocks, plants, wreckage.

- **How many and how big** come from ground character: rock abundance and the size law. For Mars-like deposits the
  measured law is exponential (Golombek and Rapp 1997 (check): the share of ground covered by rocks wider than D is
  k·exp(−q·D), with q fixed by k); airless impact ground follows a power law. The law is a block per process, so an
  alien regime adds its own.
- **Where**: each clipmap cell at each size class holds at most one candidate, kept or not by a whole-number draw
  against the density. No neighbour search, the same answer on every device, and stable as you approach.
- **How drawn**, by size:

| Size | Drawn as | Tier |
|---|---|---|
| under 5 cm (grit, gravel) | part of the material's own surface | all |
| 5 cm to 1 m | far: bumps baked into the height levels. Near (to about 60 m): instanced meshes from a shared set of about a dozen generated rock shapes (rounded, angular, slabby, pitted), turned, scaled and half-buried per instance | bumps on all; meshes on H and U |
| over 1 m (boulders, outcrops) | instanced meshes to the horizon of the walk patch, with their own shadows | H, U; bumps on B |

- Rock shape follows cause: angular near fresh craters and under cliffs, rounded where water carried it, wind-cut
  facets where sand blows, pitted and dust-capped on old airless ground. That is a choice among the shared shapes
  plus a roundness number, not a mesh per world.
- **Promoting a rock to a fact** (the flourishes of surface design 4A.3). Boulders over about 1 m are placed by a
  draw the kernel can repeat exactly (whole numbers only). So nothing needs resolving at landing, yet when a GM
  names "the split boulder" or a player shelters behind it, the kernel resolves that one, records it, and it is a
  fact from then on, with its why. Outcrops with visible layers wait on rock columns (S9).

### 3.4 Materials: structure from the process, colour from the sheet

SpaceEngine keeps 64 photographed textures per planet (about 320 MB) and picks them by biome, height and slope. We
take the mechanism and change two things.

- **A ground recipe per place**: up to four materials with weights, plus what lies over them (dust, frost, snow,
  wet, living cover). The kernel's material, cover, deposit, dust, snow and wetness layers already say what (and the
  tile channel `sand`, the share of trapped floor sand, L5, read as rippled sand; and `plume_s` and `plume_so2`, the
  shares under red sulphur and SO2 frost that active vents' plumes lay, L5, read as sulphur and frost crust); ground
  character says how coarse.
- **Structure and colour are separate.** A material's *structure* (its small heights, normal, glossiness) is one of
  about sixteen small tiling textures generated on the GPU at start from a recipe (grain sizes, clast shape,
  layering, cracks): dust, rippled sand, gravel lag, angular rubble, blocky lava, ropy lava, jointed bedrock,
  layered sediment, cracked mud, hard ice, firn and snow, salt crust, pitted regolith, sulphur and frost crust,
  soil and litter, living mat. About 45 MB on a desktop, 11 MB on a phone, downloaded: none. Its *colour* is never
  in the texture: it is the measured reflectance row for that substance (`ground-optics.ts`, the data sheet), with
  the kernel's stains, weathering, dust and wetness, seen through the lens. So the same "angular rubble" serves
  basalt on Mars, ice on Europa and sulphur on Io, and an infrared lens works on the ground as it does on a globe.
- **Laid on** with the usual repeats-hiding tricks (hex tiling or the two-sample offset SpaceEngine uses; triplanar
  on steep faces; each material read at a near and a far scale; blended by their heights so gravel sits in the
  gaps of cobbles rather than fading through them).
- **Where within the kernel's cell** each material lies is drawn from the baked ground itself (hollows, crests,
  slope, shade), held to the kernel's shares: if the kernel says 40% dust mantle, 40% of that cell is mantled.
- **How ground reflects** is one small model with three numbers per material from the sheet: how bright the grains
  are, how rough at a large scale, how strong the brightening is when the sun is behind you. Airless dust has no
  dark limb and glows round your own shadow; wet ground darkens and shines; ice glints; snow sparkles. One model.

### 3.5 Living cover joins here

**Ruling (Alex, 5 Dec 22:45): "Life colours. Just vague at the moment. They will get shape in 4.1."** So for 4.0
life at the ground is a colour only: where the kernel says there is living cover, the ground recipe takes a tint of
the life suite's producer colour, by the cover's share, with soft natural edges.

**And (Alex, 22:46): "Life will be a 'bush' of the right colour. We will add leafs or whatever in time."** So
where cover stands above the ground, 4.0 also places one plain stand-in: a soft lumpy bush shape in the producer
colour, from the same keyed scatter as the rocks (3.3). How many comes from the cover's closure, how tall from its
canopy height (a ground-hugging cushion for low cover, a tall lump for forest), nothing else. One shared shape at
three levels of detail; on phones it is a tinted bump. No leaves, trunks or species. Everything below this line is
the 4.1 shape, kept so the slot is the right one.

- A biome is not a texture. It is a **cover record** per place: how closed, how tall, how much standing mass, what
  forms, what pigments, how much litter and soil. `sse-life cover.rs` works this out per region today.
- Kernel ask: lay that record on the tiles (a `living` layer: closure, height, form index), so orbit, map and
  ground agree. Until then the slot is empty and bare ground is drawn, which is right for nearly every world.
- At the ground it does three things, all through mechanisms above: it adds materials to the recipe (soil, litter,
  mat, crust); it sets their colour from the life suite's pigments under this star's light (no green by default:
  humans and Earth are one case among any); and it feeds the scatter with densities and heights of forms. Low
  cover (mats, crusts, turf-like growth) is material plus short instanced cards near the eye. Tall forms use the
  parametric plant recipes of 4A.4 and belong to the life track; the scatter is ready for them.
- Things life builds that are landforms (reefs, mounds, peat) are landforms: section 4.

---

## 4. Landforms: one table of choices, no new simulation

Alex, 5 Dec 22:27: karst was only an example. He wants volcanoes, cliffs and any other big geological feature, to
scale, on alien worlds, from "general systems that can create interesting world features at the scale that makes
sense", by "efficient lookups and layered simplicity to create emergent complex land features". "We don't want
[to] simulate more systems but make deterministic choices based on the broad (supplied?) height data and broad
geology." This section is rewritten to that.

### 4.0 The landform table

**One mechanism: a table of rows in a pack, read the same way at every scale.** Nothing new is simulated. Each
row is a choice made from the broad land we already hold (or are supplied: measured or hand-sculpted heights work
identically, because rows only read the fields below).

```
LandformRow {
  id, name, why          "Sea stack: hard rock left standing as the cliff behind it retreated"
  where                  ranges on the broad fields: height, slope, curvature, drainage, distance to coast or
                         plate edge, material, deposit, surface age, heat flow, wetness, ice, wind, temperature
                         swing, gravity. A row is live only where every range holds.
  how_many               features per square km, as a small sum of those same fields
  how_big                a size law (smallest, largest, slope), its top capped by a lookup: what this rock or
                         ice can hold up under this gravity
  shape                  one profile from a small shared library, with two or three numbers:
                         cone, shield, dome, bowl, pit, step (cliff or scarp), ridge, flat-top, tower, trench,
                         channel, fan, mound, ring
  facing                 none, downslope, along the wind, along the stress, along the coast
  lays                   the material it exposes or deposits (feeds the ground recipe, 3.4)
  softens_with           how age, wetness or wind rounds it off
  then                   rows it switches on round itself
}
```

How it gives complex land from simple parts:

- **Placing is a keyed draw, not a search.** Each cell of the cube face at each size class holds at most one
  candidate, kept or not by whole-number arithmetic against `how_many` (the same draw as the rocks, 3.3). So a
  feature is a pure function of place: any tile can be built without its neighbours, and it is identical on every
  device.
- **The floor decides who draws it, not what it is.** A row's features larger than the fact floor are stamped into
  the kernel's height as one more term of the height function, beside craters: they are facts, on the map, named,
  and Explain reads the row's `why`. The same row's features smaller than the floor are stamped by the GPU bake.
  One table serves a 20 km shield and a 2 m spatter cone.
- **Layers read the layer above.** A size class is stamped onto the land already carrying every larger class, and a
  row's `where` reads that land. So a cliff row fires on the steep edge a flat-top row made, a scree row fires
  under the cliff, a fan row fires where a channel row leaves the scree. Nobody wrote "mesa with talus apron and
  outwash fan": it emerges from four short rows. `then` makes the common chains explicit and cheap.
- **Scale that makes sense** comes from the caps, which are lookups: cliff height from rock strength over gravity,
  volcano height from the same and from how long the source sat still, dune spacing from grain size and air
  density. Low gravity gives taller cliffs and wider tubes from the same rows. Alien regimes need new rows or new
  materials on the sheet, never new code.
- **Cost**: a handful of range tests and one hash per candidate. Estimated well under a millisecond per kernel
  tile, and nothing per frame on the GPU beyond the bake it already does.

What this is not: no fluid flow, no erosion run, no rock physics beyond what `wear.rs` and the plates already did.
Where a row's cause is not in the broad fields at all, the row is not written, and the list of missing fields is
short (last column below). "Which rock is soluble" becomes a lookup on the broad geology (where a shallow sea
stood, where a sea dried), not a new system.

### 4.0a Starter rows, by what shapes them

Each line of this table becomes several rows. Link says who draws it at its usual size (K = above the floor, a
kernel fact; C = below the floor, drawn; F = an object near the eye, promotable to a fact).

| Shaper | Landforms | Data we hold | Missing | Link |
|---|---|---|---|---|
| **Wind** | ripples, dunes (crescent, linear, star by how steady the wind is), sand sheets, yardangs, deflated stony pavements, wind streaks behind craters, sastrugi in snow, loess mantles | near-ground wind (W10), saltation, dust mantle, loose grains; crater lee and flank winds and the tile `sand` channel (L5, built) | wind steadiness over the year (for dune kind); sand supply as a budget | dune seas K; dunes and ripples C; yardangs F |
| **Running liquid** (water, methane, any) | valleys and canyons (built), gullies and rills, alluvial fans, deltas, flood plains and meanders, terraces, badlands, playas and salt pans, shore cliffs, beaches, spits | rain, run-off, flow routing, stream-power cutting, deposition, sea level (all built in `wear.rs`) | fans and deltas as named deposits; shorelines of past sea levels | valleys K; rills, fans, mud cracks C; waterfalls, arches, stacks F |
| **Sun and temperature** | frost-shattered block fields, patterned ground and frost polygons, thermokarst pits, sublimation pits and "swiss cheese", penitentes, dark slope streaks, desert varnish, thermal fracture of boulders on airless worlds, cold traps in shadowed craters | day and night temperatures, ground ice, snow, air pressure, shadows on climate (SH1), ice-shadowed deposits | the skin's daily swing as a number per place | all C; a few F |
| **Ice that flows** | U valleys and fjords (cutting is built), moraines, drumlins, eskers, crevasse fields, glacier-like flows of nitrogen or CO2 ice | glaciated cells and ice balance (built), other ices' flow from their own strength | deposit shapes; flow of ices other than water | valleys K; moraines C; crevasses, ice caves F |
| **Dissolving rock** (karst) | sinkholes, pavements, towers, blind valleys, springs, **solution caves** | run-off and water table (wetness, flow) | which rock is soluble: a lookup on broad geology (4.1) | sinkholes C; caves and towers F |
| **Tectonics** | ranges, rifts, trenches (built); fault scarps, lobate scarps on shrinking worlds (designed, TX), grabens, joint sets that guide valleys | plate history, stress, shrinkage | fault density per place | big ones K; scarps and joints C, F |
| **Volcanism** | shields, flood plains (built); flow fronts and channels, lava tubes (built), cones, spatter, cryovolcanic domes and flows, geyser fields | heat flow, lava fields, tube envelopes, plume facts; active vents as kept facts (level `vent`) with patera floors of new lava and tile channels `plume_s`, `plume_so2` (L5, built) | flow age within a field | fields K; flow texture C; tubes, cones F |
| **Impacts** | craters to the floor (built); small craters, ejecta blocks, rays, secondary chains, melt ponds | crater register, ages, size law | nothing | C; fresh rays F |
| **Tides on ice** | ridges, bands, chaos, cycloid cracks | shell thickness, tidal strain | nothing new for a first cut | C (`ice.cracks` exists) |
| **Life** | reefs, mounds, peat, stromatolite-like terraces, soil | producer guilds, cover | cover on tiles (3.5) | K where large; C |

### 4.1 Caves: the same idea, already built once

`tubes.rs` and `caves.rs` are this pattern already: an envelope per field (how much passage, how wide, how much
roof is left), then passages placed at a site by a keyed grid, with entrances where roofs end. No flow is
simulated. So caves are rows whose shape is a passage rather than a stamp. Generalise the field, not the code path:

- **Lava tubes**: built. Path follows the downhill of the day the lava ran.
- **Solution caves** (limestone, and the same for gypsum, salt, or organics dissolved by methane on a Titan-like
  world): the field is a soluble layer above a water table with flow through it. Envelope from the rock's
  solubility in this liquid, the recharge, and time. Path follows the dip of the layer and the hydraulic gradient
  toward a spring. Entrances are sinkholes and springs. "Soluble layer" is a lookup on the broad geology
  (carbonate where a warm shallow sea stood, salt where a sea dried); full rock columns (S9) refine it later.
- **Ice caves**: meltwater or sublimation through a glacier or shell. Envelope from melt rate; path downhill at the
  bed.

Same answers for all three: found from one site is the same cave found from the next; going inside stays parked
to 4.2 as today. Honest answer to "do we have limestone caves?": not today; under this section they are a few rows
and one lookup, not a new system.

### 4.2 Running rivers (Alex, 5 Dec 22:33: "We got fluvial ones? Running rivers?")

State today: the kernel has the hard part. `wear.rs` routes run-off downhill, fills lakes, cuts valleys by stream
power and lays the sediment at mouths, and every tile carries a `flow` layer (drainage per sample). Lakes and seas
are named and drawn. **No view draws a river**: nothing in the renderer reads the flow layer, and a river narrower
than a kernel sample is not water cover, so at the ground a river valley is dry.

What this design adds, all lookups on that flow layer, no new flow run:

- **A river is a channel row** following the flow layer's line. Width and depth come from the discharge by the
  measured power laws rivers obey (hydraulic geometry, Leopold and Maddock 1953 (check)), rescaled for this gravity
  and this liquid. Discharge is the kernel's run-off over the drainage, for the season on the clock, so rivers
  swell, shrink and dry.
- **Its style is a lookup on slope and load**: straight and bouldery in steep ground, braided on gravel plains,
  meandering on low silt plains with cut-off lakes beside it, a delta or fan where it meets still liquid or flat
  ground. Waterfalls and rapids where a step row crosses it.
- **The liquid is drawn by the sea's own shader** (reflection, glint, foam), made to run downhill at a speed from
  slope and depth, with white water where that speed is high. It is whatever is liquid there: water, methane, lava
  in a channel uses the same row with a glowing material.
- **Dry and frozen cases fall out**: no run-off now but old drainage gives dry beds, terraces and gravel bars
  (most of Mars); a frozen season gives river ice.
- Big rivers (wider than the floor) become water cover in the kernel's tiles, so the map and orbit view show them.

### 4.3 More features worth having, by how much they give for their cost

Cheap and striking (a row or two each, from fields we hold): shore cliffs, beaches and sea stacks; flat-tops,
buttes and badlands; dune seas with real dune kinds; fault scarps and wrinkle ridges; cinder cones, lava flow
fronts and channels; crater rays, secondaries and ejecta blocks; frost polygons and sublimation pits; glacier
tongues with moraines and crevasses; salt pans with polygon crust; ice-moon ridges, bands and chaos.

Worth it but need one small new lookup each: sinkholes and towers (soluble rock); hot springs, geyser cones and
terraces (heat flow meeting ground water); yardangs (wind steadiness); landslide scars and their debris (slope
against strength); reefs and atolls (the life suite's builders); cryovolcanic domes and flows (which ices melt).

Leave out for now: anything that needs its own run to look right (river meander migration through time, real
glacier flow, collapse sequences). Their *results* are rows above; their motion is not shown.

---

## 5. Light and air: what the eye sees

- **One sky.** Land drops its private closed-form sky and reads the tables System True already builds
  (`air-luts.ts`: transmittance and multiple scattering after Hillaire 2020), plus the two that method uses at
  the ground: a small sky picture and a small volume of "air between the eye and the scene". The closed form stays
  for the canvas tier and tests.
- **Dust, haze, fog and smoke in the air.** The weather op already gives aerosol kinds with their optical depths
  for the date. Each kind gets optics from the sheet: how much it absorbs per band and how forward it scatters
  (measured Mars dust absorbs blue, about 0.92, 0.80, 0.69 single-scattering albedo at red, green, blue (check),
  and throws light strongly forward). Result with nothing typed for any world: Mars's butterscotch day and blue
  glow round the setting sun; Earth's blue; Titan's dim orange; a dust storm that turns noon to dusk; black sky
  and stars by day on the Moon. Until grain phase tables land (ask K-e) a stand-in phase curve has a fudge row.
- **Shadows near the eye.** Each baked level gets a second small bake: how high the ground's own horizon stands
  toward the sun, and how much sky a point can see. That gives soft terrain shadows with the right edge softness
  for this sun's size, and darker hollows, for a few texture reads, on WebGL2 too. Instanced rocks get a small
  shadow map on H and U and a contact shadow on B. Two suns: the two brightest each get a pass.
- **What is between here and the sun: one lookup.** Sunlight at any point is multiplied by the transmittance of
  everything on the ray to the star: cloud decks, dust veils, rings, an eclipsing moon. For a cloud deck that is
  one read of the deck's cover picture where the sun's ray crosses the deck's height, blurred by height times the
  sun's angular size (a real penumbra: high cloud casts soft shadows, low cloud sharp ones), and coloured by what
  the deck absorbs. The deck's picture already drifts by shader between weather pictures (PR 920), so shadows pass
  over the ground with the clouds. **The same function serves a giant**: an upper deck shadowing a lower one, a
  storm tower's shadow at a low sun, ring shadow on the cloud tops. It belongs in the shared light code as one
  node, and the megastructures' "one light door per band" is the same idea at a larger scale. On U, the same
  lookup inside the air volume gives sunbeams through broken cloud.
- **The lens.** Everything above is worked in the lens's bands and exposed and tone mapped by the lens (PBR Neutral
  by default). Eye adaptation is the lens's exposure. Lamps, aurora, starlight and planetshine already exist and
  light the new materials unchanged.
- **Weather you stand in** (blowing dust, falling snow, fog pooled in low ground) is PQ20's job. This design gives
  it the air volume to draw into.

### 5.1 Cheap shader looks (Alex, 5 Dec 22:41: flowing rivers, good water, frost glisten, clouds above)

All presentation, all a few texture reads a pixel, each bound to a kernel number:
Every motion here runs on the campaign's clock (`ws.clock`, the picture clock rule of 26 Nov): a stopped clock is a
still river, and a fast clock uses the flourish system's stand-ins rather than a blur of ripples.

| Look | Trick | Bound to | Tier |
|---|---|---|---|
| Rivers that flow | two copies of a ripple normal slid along the channel's direction and cross-faded so it never stretches (flow maps) | speed from slope and depth; direction from the flow layer | all |
| Water that looks like water | mirror of the sky by Fresnel's law, the sun's glint, and colour by depth from how the liquid absorbs light (already the sea's shader); bed seen through shallow water, bent a little | the liquid's sheet rows, depth, wind | all; bed on H, U |
| White water and foam | foam where speed or slope is high, and at the foot of falls | speed, the step's height | all |
| Wet ground | darker and shinier beside liquid and after rain | wetness layer, weather | all |
| Frost and snow glisten | tiny facets keyed to place that flash as the sun or eye moves; more and smaller for fresh frost | frost and snow share, grain size, sun angle | sparkle on H, U; plain bright on B |
| Ice | glint, a blue depth by absorption, cracks from the ladder | ice thickness, sheet rows | all |
| Clouds overhead | the deck's cover picture on its own height above the eye, a few steps through its thickness for dark bases and bright edges toward the sun; it drifts by shader as from orbit and drops its shadow by the lookup above | cover, thickness, wind, drop sizes | all; full volume only on U |
| Heat shimmer, blowing dust at the ground | a thin moving veil near the surface | ground temperature, wind against the lift-off threshold | H, U |
| Fog and mist pooled in low ground | density falling with height above the valley floor, in the air volume | the weather's fog, the baked heights | all |
| Rain, snow, falling ash | streaks near the eye, a grey veil far off, splashes and settling on the ground material | the weather's rates and drop sizes | H, U; veil on B |
| Lightning | a flash that lights the cloud from inside and the ground for a frame or two | the weather's strike rate and place | all |
| Rainbows, halos, glories | never placed: drawn when the right drops or crystals are opposite or round the sun (visual polish 5.13) | particles, refractive index, the star's light | H, U |
| Lava and hot ground | glow by temperature through a dark cracked crust that drifts | ground temperature, flow speed | all |
| Shore line | breaking foam, a wet band the tide leaves, light ripples on the bed in the shallows | waves, tide range | foam on all; bed light on H, U |
| Sand on the move | low streamers snaking over dune crests | wind over the saltation threshold | H, U |
| Dust devils, geysers, vents | a soft column from a few layered cards | the weather's and plume facts | H, U |
| Glow round your own shadow | airless dust brightens opposite the sun | the material's opposition number | all |
| The sky's own show | rings as arcs, a parent planet's phases and its light on the ground, eclipses, meteors, aurora (built) | orbits, the system's dust flux | all |
| Living light | glow from life that makes it | the life suite's traits | later |
| Exosphere glow | a faint coloured band low on an airless world's sky and a tail away from the star, seen at Long exposure | the exosphere's gas columns (TX4, not built) | all, once TX4 lands |
| Plasma "tornadoes" (flux ropes) | dropped as physics by Alex on 1 Dec (TX7). Could return only as a look here if the bubble work (TX6) gives a rate | TX6 | not planned |
| Settlement lights at night | points and glow on the dark ground, from the ground and from orbit (SSE3 had this; VP12 queued) | the built layer | all |

From SSE3's list (parity audit rows A19 to A37), what bears on the ground and is still missing or partial in SSE4:
night lights and glowing life (A27, missing); the colour chart relit by this world's light (A36, designed as the
From here colour card, unbuilt); how far you can see and how far a lamp reaches (A37, FH4 next); life colours
painted on the ground (A26, words only today, section 3.5); locked "eyeball" worlds reading clearly at the ground
(A22, falls out of materials plus frost and wet rows). None needs a new mechanism beyond this note.

---

## 5A. Cloud decks and grand dives: the same system?

Alex, 5 Dec 16:46: is height layering needed for flying into a gas giant, or should the "land detail" system do
it with a silent handover from the orbit picture?

**Answer: both, and they are not two systems.** The height layers are the *facts* (the kernel already gives each
deck a real top and base, FH1, and light down the column, FH2). The close detail system is what *draws* them up
close. A dive needs layers because you must pass through things that have a top and a bottom; it does not need a
second renderer.

What is on main: from orbit a giant is one picture whose rows slide at jet speeds; "Go down" (FH8, FH9 first cut)
shows decks from inside as billowed layers with a thick-air sky and glow; GPU volumes, shafts and towers are listed
next and unbuilt. Nothing joins the orbit picture to the inside view: it is a jump.

What a deck shares with the ground, unchanged:

- **The hand-over rule.** The whole-world picture is the top of the chain; finer levels fade in by size on screen
  and average back to the picture, so the storm you saw from orbit is the storm you fall into.
- **Character numbers from the kernel** (cloud cell size, convective strength, shear between jets, deck top and
  base): the ladder's `cloud.puffs` and `giant.curls` layers already bind to them.
- **The clipmap of baked levels round the eye.** For a deck the levels hold the top's height, the thickness and the
  density instead of the ground's height and material. Seen from above, a deck top is drawn as a lifted surface
  with soft edges and its own shadows: the ground's mesh with a different material. Cheap, and it gives the towers
  and valleys of a cloudscape from a high flight.
- **Light**: the same sky tables, and the same "between here and the sun" lookup, which is what puts an upper
  deck's shadow on a lower one and a haze layer's tint on everything beneath (section 5).

Where a deck must differ:

- **It moves.** Its place key rides the deck's own drift (the row's slide the picture already uses), and its shapes
  turn over with the kernel's clock at the ladder's speed number. Ground is keyed to fixed place and never moves.
- **You go through it.** Within about a deck's thickness of it, and inside it, the baked levels are read as a
  density and marched as a short volume (this is FH9's "GPU volumes" item, given its data). Passing through the
  thick of a deck is a true white-out, which is physically right and hides the change of method: that is the
  silent handover.
- **Nothing to stand on or promote.** Storms are already facts through the weather's own pins.

So a grand dive is: orbit picture, then the top deck as a lifted cloudscape, then white-out through it, then clear
air with that deck as a ceiling and the next deck below as a new cloudscape lit through the gaps, and so on down
the levels "Go down" already names, with the light from FH2. On a world with ground the last layer is the ground,
which is why Venus, Titan and Earth get the same descent for free. Cost: one extra set of baked levels per deck in
view (two at once is enough), and the volume march only on H and U; phones keep billowed layers.

This is package GU12 below, shared with the giants' and From here builders.

---

## 6. Real elevation, when and if Alex says yes

The chain takes its top from a **height source**, and does not care which:

1. the kernel's generated relief (today);
2. measured elevation fetched as tiles (MOLA 463 m, LOLA 118 m and the like), entering the *kernel's* tile service
   as pins so the map, slopes, verdicts and ground all agree, with the kernel filling between the data's spacing and
   its own floor, tagged as fill;
3. a GM's sculpting pins.

Two more slots cost nothing to leave open: measured **ground character** where it exists (rock abundance from
orbiting thermal instruments, roughness from laser altimeters) pins those numbers the same way; and real names lay
over features without touching them. The HUD line changes to "Measured to 463 m; finer is drawn from...". No part
of GU1 to GU6 waits on this answer.

---

## 7. What a browser can reach, honestly

| | Desktop, WebGPU (H and U) | Laptop or older, WebGL2 (B, H) | Phone (B) |
|---|---|---|---|
| Baked ground to 2 cm, true mesh | yes | yes | yes, fewer levels (to about 10 cm), smaller grid |
| Materials | 4 per place, two scales, parallax at rest | 2 or 3 | 2, one scale |
| Rocks as shapes | fields of thousands, culled on the GPU | hundreds near the eye | none; bumps and normals only |
| Sky with dust, aerial perspective | yes | yes | yes, smaller tables |
| Terrain shadows, sky occlusion | yes | yes | yes |
| Rock shadows | shadow map | contact shadows | none |
| Sunbeams, cloud shadows | both | cloud shadows | cloud shadows |
| Frame target (soft) | 60 | 30 to 60 | 30 |
| At rest | sharpens over 0.5 to 3 s on every tier (the still tier): more samples, parallax, finer levels. Postcards are taken from this | | |

- What SpaceEngine has that we will not match moving: a native engine's headroom (it spends hundreds of megabytes
  on detail textures alone), and volumetric clouds seen from the ground at full quality. What it does not have:
  rocks as objects, vegetation, or a cause behind any of it.
- Browser limits designed round: no tessellation (the clipmap mesh does the job); compute shaders only on WebGPU
  (every bake is an ordinary draw, compute is used only to cull instances on U); first use of a new shader can
  hitch (bake shaders are compiled during the descent); phones overheat (the governor already steps tiers down).
- The risky parts, named: instanced rocks at a distance on middling GPUs; anti-repeat reads times four materials on
  integrated graphics; popping where baked bumps hand over to rock meshes. Each has a cheaper setting to fall to.
  Speed targets are soft; GU2 measures before anything is promised.

---

## 8. Packages

One at a time per builder; three can run side by side at the start (sky, ground, kernel). Sizes are guesses.

| Package | What | Needs | Size | Lane |
|---|---|---|---|---|
| **GU1 Sky with dust at the ground** | Land onto the shared sky tables; aerosols from the weather op with sheet optics; aerial perspective volume; fudge row for the stand-in phase curve. Check: Mars midday tan and sunset blue, Earth blue, Moon black with stars, with nothing typed per world | nothing | M | renderer; no golden |
| **GU2 The baked ground** | whole-number place noise for shader and processor; clipmap levels baked from the kernel patch; clipmap mesh; normals; horizon shadows and sky occlusion; walking on it; HUD line; measures cost on three tiers. Uses only numbers that exist today (site roughness, age, material, slope). Replaces `decoration()`; closes VP3 part 4's "next" | nothing | L | renderer; no golden |
| **GU3 Ground character and the landform table** | `read_ground_character`: the section 3.1 numbers as lookups, packed; the landform table (4.0) as pack data with its shape library and keyed draw, read by the GPU bake for features below the floor; a first twenty rows | W10 wind (on main) | L | kernel, own area golden |
| **GU3b Big landforms as facts** | the same table as one more term of the kernel's height function for features above the floor (shields, cones, cliffs, flat-tops, towers), on the map and named | GU3 | M | kernel **core lane** (tile heights move), one at a time |
| **GU4 Materials** | the structure kit generated on the GPU; the ground recipe; colour from the sheet through the lens; the one reflectance model; placement within the cell held to kernel shares; empty living slot | GU2; better with GU3 | L | renderer |
| **GU4b Life cover on the tiles** | the kernel lays `sse-life`'s regional cover (closure, canopy height, producer colour) on the tiles as a `living` layer, so the 4.0 tint and bushes have something to read | life track's cover (on main) | S to M | kernel; core lane if tile hashes move |
| **GU5 Rocks and boulders** | size laws as blocks; the keyed scatter; shared rock shapes; instancing and culling; shadows; bump fallback | GU2, GU3 | M to L | renderer plus a small kernel block |
| **GU6 Cloud and ring shadows, one lookup** | the "between here and the sun" node in the shared light code; ground first, then offered to the giants' thread for deck-on-deck shadows | GU1; cloud deck pictures (on main) | M | renderer, with the air thread |
| **GU7 The same ground under the free camera** | System True and low flight read the same baked levels beneath the deep patch, so orbit to boot is one picture | GU2, GU4 | M | renderer, with the world pictures thread |
| **GU8 Living cover on the ground (4.1; in 4.0 a tint in GU4 and plain bushes in GU5, once cover is on the tiles)** | kernel lays `sse-life` cover on tiles; palette from pigments; mats and low cover; scatter feeds for tall forms | GU4, GU5; life track | L | kernel core lane plus renderer |
| **GU9 Promote a rock** | the kernel repeats the boulder draw; pin, name, why; outcrops with layers once S9 exists | GU5 | M | kernel |
| **GU3c Running rivers** | channel rows on the flow layer; width, depth and style lookups; flowing liquid with the sea's shader; big rivers as water cover on tiles | GU2, GU3 | M | renderer plus a small kernel part (core lane only for the tile cover) |
| **GU5b Marks a landing leaves** | a blast scar under the engine (loose material blown clear by thrust against its weight, to bedrock where thin), footpad dents and tracks where the party walked or drove, laid into the baked levels and kept with the landing | GU2, GU4 | S | renderer, with the landing run-through thread |
| **GU10 Caves as rows** | cave fields generalised from lava tubes (solution, ice); "soluble" as a lookup on broad geology; sinkhole and tower rows | GU3 | M | kernel |
| **GU11 Measured ground** | the height source seam and measured ground character pins | Alex's answer on real elevation; the fetched-file route | M | with "Real Sol ground" |
| **GU12 Decks up close and the dive** | a deck's baked levels (top, thickness, density) keyed to its drift; deck tops as lifted cloudscapes; the short volume march inside (FH9's volumes); orbit picture to "Go down" with no jump | GU2, GU6; FH1 to FH3 (on main) | L | renderer, with the giants' and From here builders |

Suggested order: GU1, GU2 and GU3 now, in parallel. Then GU4, then GU5 and GU6. GU7 and GU12 after GU4 and GU6. The rest when their
needs land. First visible win: GU1 (days), then GU2.

Golden numbers (Alex, 5 Dec 22:31: they need updating, with more): GU3 adds its own area golden with a wider set
of fixture worlds than today's (low and high gravity, airless, thick air, icy, wet, lava, a supplied-height world),
each pinning the ground character numbers and the landform draws at fixed places. GU3b then moves the core lines
once, on purpose, with the reason in its package log, and adds landform cases to the core contract so big features
are guarded from then on.

Checks, in the house style: every block has its unit and its citation or a fudge row; GU2's "never moves a fact"
is a test (drawn ground averaged to the kernel's spacing equals the tile within a stated tolerance); the scatter's
"same on every device" is a test on the whole-number draw; reference postcards (Mars from a lander's mast, the
Moon, an ice moon, a wet world) are shot after each package and judged only when GU4 is in, per "picture
judgements wait".

---

## 9. Questions for Alex (all answered 5 Dec 2026: yes as recommended; see the top of the note)

1. **Accept the chain** (kernel facts, then ground character numbers, then GPU-drawn ground keyed to place), built
   for Land first and then shared with the free camera? Recommend yes.
2. **Generated materials, not photographs?** Structure textures made on the GPU at start, colour always from
   measured reflectance through the lens. The alternative is shipping 40 MB or so of free photo textures as
   SpaceEngine does: quicker to look good, but the colour would be painted, lenses would not work on it, and it is
   a download. Recommend generated, with packs allowed to add structure textures later.
3. **Big rocks: drawn until someone cares, then facts?** Boulders are placed by a draw the kernel can repeat, and
   become recorded facts only when named, pinned or used. The alternative is the kernel resolving every boulder at
   every landing. Recommend promote on demand.
4. **Bare worlds first, plants after?** ANSWERED 5 Dec 22:45: life colours stay vague for now and get their shape
   in 4.1; 22:46: life is a "bush" of the right colour for now. So 4.0 draws a tint (GU4) and plain bushes (GU5),
   and GU8 is a 4.1 package.
5. **The landform table as written in 4.0** (rows of where, how many, how big, shape; keyed draw; big ones stamped
   into the kernel's height as facts, small ones drawn; no new simulation)? Recommend yes. One thing to know: big
   stamped features change the kernel's heights, so GU3b moves core golden lines, on purpose, once.
6. **Phones:** textured ground, true sky, shadows, no rock fields, sharpening at rest. Acceptable? Recommend yes.
7. **Start GU1, GU2 and GU3 now on three builders** (Opus), ahead of your answer on real elevation, which nothing
   here waits on? Recommend yes.
8. **Dives into giants through this system** (section 5A): decks stay kernel facts with real tops and bases, and
   the close detail system draws them, with the white-out inside a deck as the silent handover? Recommend yes, as
   GU12 after the ground and the shadow lookup, rather than a separate layered-giant renderer.

---

## 10. Sources

- SpaceEngine developer posts: "Detail textures for planets" (2011) https://spaceengine.org/news/blog110730/ and
  the terrain engine post of Nov 2017 https://spaceengine.org/news/blog171102/ (four maps per terrain block; splat
  maps with four of 64 materials per planet; 1024 px detail textures, about 320 MB; small, large and modulation
  textures blended by height; Quilez's anti-repeat method; planned blending of real Earth and Mars data).
- A real-scale planet in the browser moving its level-of-detail work to the GPU (2026):
  https://forum.babylonjs.com/t/wip-real-scale-planet/56910 . TerrainView in WebGPU with batched GPU tiles:
  https://dev.to/the_lone_engineer/terrainview7-full-scale-planet-rendering-in-webgpu-emscripten-now-with-precomputed-atmospheric-18ik
- Mars sky simulation with measured dust optics: https://stevealbers.net/albers/allsky/mars.html
- From memory, to be checked through `scripts/citations.py` before use: Losasso and Hoppe 2004 (geometry
  clipmaps); Hillaire 2020 (sky and aerial perspective; already used in `air-luts.ts`); Golombek and Rapp 1997
  (rock size law); Heitz and Neyret 2018 and Mikkelsen 2022 (hex tiling); Hapke (regolith reflectance); Cornet et
  al. 2015 (dissolution landforms on Titan); Blair et al. 2017 and Sauro et al. 2020 (already cited in `caves.rs`).
- In the repo: `handover/design/SSE4-surface-design.md` 3, 4, 4A, 7; `SSE4-surfaces-and-rendering.md` 3.3, 3.4;
  `SSE4-visual-polish-design.md` 3, 5.13, 6, 8; `handover/status/detail-ladder.md`; project files
  `sse4/audits/end-to-end-gaps-2026-12-05.md`.
