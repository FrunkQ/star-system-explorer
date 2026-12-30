# SSE4: megastructures dressed in the Shipyard (track MY)

Design note, 28 Dec 2026. Thread "Build megastructures in the Shipyard" (Fable). Design only, no code and no pull
request. Read against PR 1397's head `7969884c4`. **Proposed; not accepted.** It enters the repo as
`handover/design/SSE4-megastructure-shipyard-design.md` with the first code that builds it.

Alex's brief, 27 Dec 2026:

- 23:37: "see if we can use the same shipyard - but at scale - offers microdetail - you can select shape, antenna...
  they will need ports everywhere. and render engine will have to be careful handling it as it is huge. should be able to
  look inside for biomes, etc."
- 23:39: "just so users can beautify it using some generation parameters like any other colony".

Concept pictures A to E (quick sketches by a throwaway shader, not the app's renderer) are in project files at
`sse4/mockups/2026-12-27-megastructure-shipyard/`, with the shader that drew them.

Honest state of this note: nothing in it is measured. Every cost is an estimate for the first package to measure. Where
I read the code I say so; where I did not, I say "not checked".

---

## 1. The short answer

1. **A megastructure is dressed, not assembled.** The user picks a shape and size (the megastructure record, owned by the
   thread "Bring SSE3's megastructures into SSE4"), then a style and four sliders (how busy, how worn, how lit, how many
   ports), and presses Roll again until they like it. This is the base maker's way of working, in the same Shipyard,
   on a third tab beside the ship builder and the Base yard.
2. **Its skin is drawn the way the ground is drawn, not the way a ship is drawn.** A ship is a few thousand triangles
   made once. A hull 100 km or 100 million km across cannot be. So the hull is cut into tiles keyed by whole numbers,
   exactly as a world's ground is (`ground-clipmap.ts`: a node is face, level, i, j), and detail is worked out per
   tile from its key only as the camera comes near. The same hull is the same on every device, and nothing is stored.
3. **Three tiers, the same three the ground has.** Placed things are facts in the record (a dish, a harbour mouth, a
   dock trench: a few dozen at most). Districts are generated from the seed by an editable table (armour, city, docks,
   radiators, works, glass). The drawn skin (plates, blocks, hatches, windows, lights) is the Shipyard's own plating
   rule (`materials/plating.ts`, YD12a) carried up in scale. No pictures are loaded for any of it, so the 16-texture
   limit is not touched.
4. **Ports are places with keys, not records.** A rule says how many ports of each size a district has. Each port is a
   tile key, so a billion of them cost nothing until one is used. A ship docks at one through the existing attach work
   (PR 1397, `berth.ts`): the port's key gives the door, its facing and its width.
5. **The inside is a hollow with the ground facing inward.** Cutting the picture open (a look, like Wireframe) shows the
   shell's decks as bands and any hollow. A garden in a hollow gets its land, water and plants from the app's own
   climate and life, never painted. In 4.0 that is an honest whole-garden average; flying about inside with weather
   needs the inside-out ground already accepted for 4.1 (megastructures design section 12, MG14).
6. **The renderer is careful by construction.** A megastructure is one node in the render engine's tree whose children
   are its hull tiles (one render engine design, section 2). Far away it is the plain shape the other thread draws;
   near, tiles take over with the same total light. Numbers sent to the graphics card are metres within one tile,
   never metres from the centre.
7. **Physics stays honest.** Nothing in the dressing changes a sum. Strength, mass, spin and the verdict come from the
   kernel off the record; the yard shows them beside the sliders and refuses nothing. What is generated is marked as
   decoration, as the ground's keyed bumps are.
8. **Almost no kernel growth.** The dressing is renderer code and pack data. The kernel gains one small thing in 4.0 (a
   port key as a place a craft can be held at), and the garden's average climate reuses blocks that exist.

## 2. What exists, and what each part becomes

Checked in the code at `7969884c4` unless marked.

| Exists | Where | Used here as |
|---|---|---|
| The megastructure record: a form (type and settings) inside `construct.design`; the kernel works out shape, strength, place, effect | thread "Bring SSE3's megastructures into SSE4" (being written, not on a branch; not checked) | The thing being dressed. This design adds `form.dress`, which that thread carries untouched |
| The megastructure design and its rulings: parameter sheet not parts, style is cosmetic, generic names, one shared panel material, frames | `handover/design/SSE4-megastructures-design.md` 10.8 to 10.11, 11, 12, 16A | The rules this note keeps |
| The station builder's megastructure verdict | `station-design.ts` `megaWords`, field `mega` | The handover: past it the Shipyard offers "Make it a megastructure" |
| The base maker: people and purpose in, a laid-out base out, styles, Roll, the Base yard tab, towns of blocks | `base-maker.ts` (`makeBase`, `styleFor`, `TOWN`), `room-masses.ts`, `BaseYard.svelte` | The way of working, the wizard, the looks, and the town blocks used as city districts |
| Plating: panels, seams, fixings, hatches, wear, worked out at a point in metres, fading by pixel size, no pictures | `materials/plating.ts`, `dress.ts`, `HullState` | The finest tier of the hull, unchanged. This design adds the coarser tiers above it |
| Windows with rooms behind them | `materials/rooms.ts` | Lit windows on city districts |
| Part shapes as data, including dishes, rings and lattices | `part-form.ts` (`sse.form/1`) | Big placed features are ordinary Shipyard parts, scaled |
| The material library | `materials/library.ts`, `sse.material/1` | Every surface names a library material |
| Ground tiles keyed by whole numbers, baked finer level by level, drawn as one small grid per level | `ground-clipmap.ts`, `gpu-ground.ts`, `place-noise.ts` | The model for hull tiles |
| The ground's want list and node store | `ground-wants.ts`; one render engine design section 8; UR3 node store | Hull tiles are asked for and kept the same way |
| Constructs as nodes in the one tree; "megastructures large enough to matter declare a shallower depth" | one render engine design 16.2; `gpu-space-built.ts` (UR8) | Where a megastructure sits in the picture |
| Frames: f64 local to the parent, the camera taken off before float32 | `frames.ts`, `handover/rendering-rules.md` | Used as it is |
| Attach and detach: a craft held at a place, doors face to face | `berth.ts` (`DockPlace`, `berthOf`), kernel AT1 to AT4 | Ports |
| A station's docks by ship size | `StationSums.docks` | How many ports of each size the traffic needs |
| Interiors as spaces joined by ways; no deck plans | `handover/design/SSE4-interior-sites-design.md` 1, 4 | The inside's big spaces; the ruling this note keeps |
| Climate, life's cover and pigments | weather, vegetation (VG), life from energy | The garden |
| The 16-texture limit and its check | `handover/packages/HZ3-room-for-textures.md` | A hull material uses no textures of its own |

New in this design: the dress record, the district table, hull tiles, the port rule, the cut-open look, the garden's
average climate, and the yard's third tab. Everything else is reuse.

## 3. Words

| Word | Means |
|---|---|
| **Dress** | Everything about a megastructure's look that is not its shape or its physics: style, seed, sliders, placed features, port rule, what is inside |
| **Sheet** | One named surface of a shape, flattened to a rectangle in metres: a ball has six (the cube faces, as worlds have), a cylinder a wall and two ends, a band an inside, an outside and two rims |
| **Tile** | One square of a sheet at one level: (sheet, level, i, j). Level 0 is the whole sheet; each level halves the side |
| **District** | What one coarse tile is for: armour, city, docks, radiators, works, glass, frame, bare |
| **Feature** | One big placed thing: a dish, a harbour mouth, a trench, a tower, a drive block. A fact in the dress |
| **Port** | A place on the hull a craft can be held at: a pad, a bay door, a berth in a trench, a harbour mouth |
| **Hollow** | A space inside the shape with a surface facing inward |
| **Garden** | A hollow with air, light and living cover |

## 4. The record: `form.dress`

Agreed with the record's owner (27 Dec): `construct.design = {form: {type, settings, dress}}`. The kernel's sums never
read `dress`. It is small and every field is optional; an empty dress is the plain shape.

```
dress: {
  format: "sse.dress/1",
  style: "ceramic",            // a style id from a pack (section 6)
  seed: 4417,                  // whole number; Roll again changes only this
  busy: 0.5, worn: 0.35, lit: 0.5, ports: 0.5,   // the four sliders, 0 to 1
  livery: { ... },             // the Shipyard's own livery record, as a ship wears
  features: [ { id, kind: "dish", sheet, at: [u, v], size_m, turn_deg, part?: "<part id>" } ],   // at most 64
  pinned: [ { tile: "<key>", district?: "docks", port?: "bay-200" } ],                           // hand changes, at most 256
  inside: { look: "decks" | "garden" | "none", hollow?: "<name>", garden?: { light_w_m2, water_share, air: "<mix id>" } }
}
```

- **Looks only.** A feature or a garden that should do physics (a dish that is a weapon or a mirror, a garden that
  holds air) names a component in `form.settings`, which is the megastructure design's mechanism (its section 5:
  emit, mirror, enclose, spin). The dress says where it is and how it looks; the component says what it does. One
  feature, two halves, as a ship part has figures and a form.
- **Everything not in the record is worked out from the seed and tile keys.** So a megastructure costs a few hundred
  bytes in a save file whatever its size.
- **Pins are how a hand change survives a re-roll**: drag a port, repaint a district, and that tile is pinned.

Asked of the record's owner (sent 27 Dec): the worked-out shape lists each sheet with its size in metres and each
hollow; `settings` stays open to extra keys; spin is readable from the worked-out shape.

## 5. The hull as ground: sheets and tiles

**Sheets.** Each shape type declares its sheets and, for each, a rule from (u, v) in metres to a point and an outward
direction in the structure's own frame. This is the only geometry code a new shape needs, about twenty lines each:
ball (six cube faces, the worlds' own projection), cylinder, band, torus, disc, sheet, cable. A compound shape lists
the sheets of its pieces.

**Tiles.** A sheet is a quadtree. The tile key is hierarchical: a child's key is worked from its parent's key and
which quarter it is, never from large i and j. That matters at the top end: a band at 1 AU is 9 × 10^11 m round, so
tiles of 1 m sit 40 levels down, past what 32-bit whole numbers hold. A chained key has no depth limit and the shader
never sees a large number.

**In the tree.** The megastructure is one node (one render engine design 16.2), drawn by the Mesh mechanism. Its
children are its level-0 tiles; theirs are the next level. The tree's rules then apply with nothing added:

- *Always a picture*: an unresolved tile is its parent, stretched.
- *Refine by pixels*: a tile splits when it is wider than the one threshold the governor already drives.
- *Conserved hand-down*: a tile's mean colour and mean night light are worked out from its key in closed form (the
  district table gives each district's mean), so a tile and its four children carry the same light. Far off, the whole
  structure is its plain shape with the dress's mean tint: this is where the other thread's drawing ends and this one
  begins, and the two agree because the mean is one function.
- *Camera-relative*: each drawn tile has its own origin, held in f64 on the processor; the graphics card gets
  positions in metres from that origin (never more than the tile's side) and the camera's offset already taken off.

**The mesh.** One small grid (33 by 33 corners, the ground's size, to be measured) drawn once per visible tile, bent
to the sheet and raised by the tile's relief. Relief is the large shapes only (a trench, a harbour mouth, a district's
raised blocks above about a tile-corner spacing); finer relief is shading. So the triangles cost no memory of their
own, as on the ground.

**How many tiles.** The walk draws a tile only if it faces the camera, is in view and is wider than the threshold. For
a hull filling a 1080p screen that is a few hundred tiles, as for a world (not checked against the ground's own
count; the first package measures it).

**Shadows.** The sun's shadow of the whole shape on itself (the dish on the hull, a trench wall on its floor) comes
from the shape's sheets as a few analytic occulters where they are simple (a ball, a cylinder, a disc) and from the
shadow picture `shadow-fit.ts` already points at what is in view for the near field. Not checked that `shadow-fit.ts`
copes with a caster 100 km away: a risk (section 13).

## 6. Three tiers of detail

### 6.1 Placed: features

At most 64, each a fact in the dress. Two kinds:

- **Standing features** are Shipyard parts with an `sse.form/1` shape, scaled to `size_m` and stood on the hull at
  their place: dish on a mast, tower, crane arm, drive block, sail mast, lamp. The Shipyard's bench is where a new one
  is made, so a user's own antenna is a part like any other. A part scaled a thousand times keeps its 9,000-triangle
  budget and gets its fine detail from the hull rule, not from triangles.
- **A dish is sunk by default** (Alex, 27 Dec 23:53: "the antenna sunk"): on a ball or any thick hull the usual dish
  is a great shallow bowl carved into the hull, with its feed standing in it. It reads from far away and casts no
  odd shadow. A dish standing off the hull on a mast stays as an option, and is the only form on a thin hull.
- **Carved features** change the tiles under them: sunk dish, harbour mouth (a hole into a hollow), dock trench (a groove round a
  latitude or along a length), window strip (glass over a garden), pit, terrace. Each is a small rule the tile's
  relief reads, as the ground reads its `Hole` list (`ground-solids.ts`).

The generator places a style's usual features (a harbour moon gets a mouth at a pole and two trenches; a long garden
gets three window strips and a dock ring at each end). The user drags any of them over the hull, resizes, deletes or
adds from a short list. That is the whole of "select shape, antenna".

### 6.1a Colour: one quiet hull

Alex, 27 Dec 23:53, of the first sketches: "less like a football design". Rule: **a style gives a hull one colour.**
Districts differ by small shifts of tone, shine and relief, never by hue, so size is read from plating, trenches,
blocks and lights. Strong colour comes only from the livery the user chooses (a band, a sector mark, a number), and
the generator adds at most one band by itself. The second-draft pictures (A2, D2, E2) show it.

### 6.2 Generated: districts

One table, pack data, editable and extendable by a pack (as the ground's landform rows are, ground design section 4):

| Column | Meaning |
|---|---|
| `id`, `name` | armour, city, docks, radiators, works, glass, frame, bare |
| `share` by style | how much of the hull a style gives it at Busy 0.5 |
| `likes` | where it sits: near a trench or mouth (docks), on the side that sees least sun (radiators), over a garden (glass), near the equator of a spun hull (city, where spin gives weight) |
| `tile_m` | the size of one district plot |
| `relief_m`, `blocks` | how high it stands and how many raised blocks a plot has |
| `material`, `plating` | library ids; a district may shift its style's tone by a few per cent, not its hue (6.1a) |
| `lights`, `windows` | night light per square metre at Lit 0.5, and its colour |
| `ports` | ports per square kilometre by size class at Ports 0.5 |
| `pieces` | which Shipyard parts or town blocks stand on it near the camera |

A plot's district is a keyed draw from the table, weighted by `share` and `likes`. The `likes` inputs are physical
where they can be: the sun's side from the structure's place and turn, weight from spin and radius. Radiators facing
away from the star and cities where there is weight are the "physics drives looks" rule; the megastructure design's
own rule (style "may never hide a radiating or collecting face") is kept because the faces that do the radiating are
the record's, and the table can only dress them.

### 6.3 Drawn: the hull rule

One function on the graphics card (and the same on the processor for tests, as `plating.ts` is written over
`TOps`). At a point on a tile it returns colour, shine, a small height and night light, in this order of scale:

| Scale | What | From |
|---|---|---|
| 10 km to 500 m | district plots, their tint and edges, painted bands, big blocks | district table, livery |
| 500 m to 20 m | blocks, pads, port doors with frames and beacons, window walls, radiator fins | district row, port rule |
| 20 m to 2 cm | panels, seams, fixings, hatches, wear | `plating.ts` as it is |

Each scale fades by its own size against the pixel, largest last, which `plating.ts` already does for its own range,
so a hull seen whole still shows it is made of pieces. Faded lights add their mean, so the night side glows evenly
far off and resolves into windows close to. No pictures are read: the count of textures is whatever one ship's hull
uses today.

It is **one shader program**, built with the stage's fixed set (one render engine design section 8: no new program
after the stage starts). Style, sliders, seed and district rows reach it as numbers, so a slider or a Roll builds no
shader, as `HullState` already works for wear.

### 6.3a Lights: the night side is lit from the first build

Alex, 28 Dec 00:04, of the second sketches: "lights?". Rule: **a dressed hull is never dark past its terminator.**
Lights are part of the hull rule from its first package (MY2), not a later extra. Pictures A3, F and G show it.

- **Where**: windows on city districts, rows along every dock trench, the glow of a harbour mouth from the hollow
  behind it, a beacon at each port in its size class's colour, and a few working lights on works and frame. Armour,
  radiators and bare hull stay dark. So the pattern of light shows where people live and work, which is the district
  table again and not a second scatter.
- **How much**: each district row gives light per square metre at Lit 0.5; the Lit slider scales it. A style gives
  the colours.
- **By distance**: far off a district is a glow, nearer it breaks into points, close to into windows with rooms behind
  them (`rooms.ts`) and beacons. A point smaller than a pixel is drawn one pixel wide and dimmer by the same share, so
  the total light does not change as it resolves and nothing flickers.
- **One light system**: a hull's lights are city lights in the megastructure design's sense (`built.emit`), so their
  total is a figure the light door and remote sensing can read: a lit megastructure is seen from far off for a reason.
  They do not light the hull round them in 4.0 (no pools of light on plating); that waits for the light list of the
  render engine (UR6), with its cap by quality tier.
- **Exposure**: the camera's own meter (LT6) decides how bright they look beside a sunlit limb, as for any night side.

### 6.4 Near pieces

Within a few kilometres, a plot's `pieces` are drawn as real meshes: instanced Shipyard parts (towers, tanks, cranes,
dishes) and the base maker's town blocks (`TOWN`), placed by keyed draw on the plot. Counts are capped by quality
tier; past the cap or the distance they are the hull rule's blocks, at the same places and sizes, so the swap is not
seen. A phone may draw none.

## 7. Ports everywhere

- **A port is a key.** `port:<tile key>:<n>`. The port rule turns a plot's key into its ports: how many, of which
  size class, where on the plot, facing out. Nothing is listed or stored. "Ports here" for a part of the hull is one
  walk of the tiles in view.
- **Size classes** come from pack data, not code: pad (a lander stands on it), bay door (a craft goes through; width
  from the class), trench berth (held alongside), harbour mouth (through into a hollow). The kernel's station sums
  already count docks by ship size (`StationSums.docks`): the megastructure's traffic sets how many of each class the
  Ports slider's middle means, so a quiet hull and a busy one differ for a reason.
- **Docking is the attach work, with one new kind of place.** A craft is held "at a place" on its carrier (AT1). Today
  a place is one of a few words (`MountPlace`). The kernel learns that a megastructure's place may be a port key. The
  renderer turns the key into a `DockPlace` (where, facing, door width) and `berthOf` does the rest unchanged. Many
  ships at once is already allowed ("stations can attach many ships", Alex 27 Dec).
- **Choosing one.** "Dock here" on the hull takes the port under the pointer. "Dock" from a ship's menu takes the
  nearest free port of a class that fits on the side the ship arrives from. A port in use is a fact (the held craft
  names it), so two ships never take the same one.
- **A port with a name becomes a record**, as any stub does when a GM names it (megastructures design section 4):
  "Bay 7, the customs dock". Pinned in the dress so a re-roll keeps it.
- **Spin.** On a spun hull a port away from the axis moves; AT4 notes that "a door on a turning section is not
  offered". For megastructures that would rule out most ports, so the port rule marks which are on the axis (free to
  use now) and which need the ship to match the turn, and the yard says how fast the rim moves. Matching a turning
  port is flight work for the attach thread, not this track (question 6).
- **Seen from far.** Each port's beacon is part of the hull rule's light, so a hull's ports read as a scatter of
  points on its night side, in the classes' own colours.

## 8. The inside

Three steps, each useful alone.

**8.1 Cut open (a look).** A press in the camera bar cuts a wedge out of the picture. The cut faces are drawn by the
hull rule with a "section" table: bands by depth (armour, services, living decks, holds, core), sized from the
kernel's shell thickness and the structure's sums, with the big spaces shown as rooms. Hollows show as what they are.
It is a picture of the record, not a deck plan: the ruling "no interior deck plans" stands (interior sites design
section 4), and what is named inside are the same few big spaces that design calls an interior's spaces (hangars, the
garden, the core, the drive hall), joined by ways. The survey map (IS5), when built, shows a megastructure's inside
with no new work.

**8.2 A garden (4.0, an honest average).** A hollow with `inside.look: "garden"` has an inward sheet. What grows there
is worked out, never painted:

1. The light is the garden's own: a lamp's power and colour, or sunlight through glass (the light door, LD1, at the
   structure's place, times the glass's share).
2. The kernel's climate blocks give one mean temperature and a wet share from that light, the air mix, the water
   share and the weight from spin. One box, no weather.
3. Life's cover and pigments (vegetation VG, life from energy) give what grows under that light and temperature, and
   its colour under that lamp: a garden under a red lamp is not green.
4. The renderer draws the inward sheet with the ground's own drawing: land, water, cover, cloud as a share.

It is a fudge, registered as such (MY-garden-box): a real garden has weather and a day. It is right in the mean and
it follows every edit.

**8.3 Fly inside (4.1, with MG14).** The megastructures design left inside-out ground for 4.1 (section 12, ruling 8)
with one rule to keep it possible: new surface and climate code takes the ground's shape as an input. With that, a
garden is a surface like any world's: climate on a strip or drum, rivers downhill under spin weight, the far side of
the land overhead in place of a sky. This track's part is small then: the hull tiles already are a keyed ground on a
non-ball shape, so the inward sheet becomes the ground view's shape. Whether the surface and climate code kept that
rule has not been checked; MG14's owner must.

## 9. The yard: the third tab

In the Workshop's Shipyard, beside the ship builder and the Base yard (it is the same `rail` entry: no new tab at the
top level). Working name "Megastructures" (question 1).

1. **Start**: from a shape template, or from a station whose builder says it is past the megastructure line ("Make it
   a megastructure" on the `mega` verdict).
2. **Shape and size**: the record's own settings, shown here but owned by the record's sheet. The kernel's verdict is
   always in view beside them: what holds it up, what material it needs, how far past any real one, its spin and
   rim weight. Nothing is refused.
3. **Style**: a row of pictures, drawn live. A style is a pack row: district shares, library materials, usual
   features, lamp colours. The base maker's eight looks (grown, crystal, salvage and the rest) are offered where their
   `masses` suit.
4. **Four sliders**: Busy, Worn, Lit, Ports. And **Roll again**.
5. **Features**: the placed list. Drag on the hull; add from a short list or from the user's own parts.
6. **Inside**: none, decks or garden, with the garden's light, water and air.
7. **Picture**: the True view of it at its place, with the camera bar and shutter, so the listing postcard is one
   press. Cut open is a look on that bar.

Every control is a row of the command table (`screen-commands.ts`) called through the door, so Orac and the tests
dress a megastructure with the same commands.

## 10. Templates and names

Shapes of our own under names of our own, as the megastructures design rules (10.8: generic and scientists' names
only; no names or designs from film, television or games). Proposed first set, each a record plus a dress:

| Template | Shape | What marks it out |
|---|---|---|
| Harbour moon | ball, 120 km | harbour mouth at a pole, two dock trenches off the equator, a great dish sunk between them with its feed on three struts; a spun garden drum inside |
| Bastion | ball, 160 km | armour style, few lights, a large sunk emitting dish that is a real `built.emit` component with a real power figure; the "giant armed station" of megastructures design 10.8 |
| Long garden | cylinder, 140 km by 32 km | window strips over the land, dock rings at both ends (an O'Neill cylinder past its material line) |
| Crown | torus, 400 km | a spun ring city with a glass roof |
| Reef | compound | salvage style, frame districts, hundreds of small ports |

Alex's "that is a death star" names what the choices can make, and he asked for the dish sunk as that one's is. We
take the idea and not the layout: the Bastion's bowl sits where the generator's roll or the user's drag puts it, its
feed stands in it on struts, the default has no trench round the equator, and the name and the look are ours. A fan
may dress their own however they like and publish it as fan content, by the standing ruling on fan packs.

## 11. Packages

Sizes and speeds are estimates; each package's first job is to measure its own. Kernel size was about 23.0 of
25 MiB on 27 Dec (size review), so anything in the kernel is counted in kilobytes.

| Package | What | Needs | Kernel size | Speed | Golden |
|---|---|---|---|---|---|
| **MY0** | `sse.dress/1` format and its strict reader; the district and style tables as pack data; the keyed draw (chained tile keys, district of a plot, ports of a plot, a tile's mean) as plain numbers with tests that the processor and the shader agree | the record's branch | none (renderer and pack) | nothing drawn | none |
| **MY1** | Sheets for ball, cylinder, band, torus, disc; hull tiles as children of the construct's node in the node store; the walk, the want list, camera-relative origins; level 0 equals the plain shape; the far mean | MY0; UR8 | none | estimate: the ground's own tile cost; target under 2 ms a frame for the walk at 1080p on the RTX 4070 | none |
| **MY2** | The hull rule on the graphics card over `plating.ts`: districts, blocks, windows, lights, fading by scale; one program in the fixed set; no textures | MY1 | none | estimate from YD12a (a hull filling 1080p 2.4 to 3.7 ms, 4K 8.7 to 13.9 ms): target no more than 1.5 times that; measured on the PC | none |
| **MY3** | Features: standing (scaled Shipyard parts) and carved (mouth, trench, strip, pit) read by the tile relief; the generator's usual features per style | MY1 | none | a few scaled parts; small | none |
| **MY4** | Ports: the rule, size classes as pack data, `DockPlace` from a key, the kernel's place accepting a port key, "Dock here", ports in use, ports named | MY2; PR 1397 merged | estimate under 20 KiB (one enum case and its checks) | one tile walk per ask | area (attach) |
| **MY5** | The yard's third tab: start, style row, sliders, Roll, features by drag, verdict in view, Picture, commands through the door | MY2, MY3 | none | Roll redraws in one frame (numbers only) | none |
| **MY6** | Near pieces: instanced parts and town blocks on plots, capped by tier | MY2 | none | capped: target under 2 ms on the 4070, none on a phone | none |
| **MY7** | Cut open: the wedge, the section table, big spaces named as interior spaces | MY2 | none | as MY2 | none |
| **MY8** | The garden as an average: light, one-box climate from existing blocks, cover and pigments, drawn on the inward sheet; fudge row MY-garden-box | MY7; LD1; VG | estimate under 50 KiB (a new op wiring existing blocks) | one short ask per edit | area (new) |
| **MY9** | Templates of section 10 as a pack, the Bastion's dish as a real component | MY3, MY4, the record's components | none | none | none |
| **MY10** | Fly inside: the inward sheet as the ground view's shape, with MG14 | MG14 (4.1) | MG14's, not this track's | not estimated | later |

Order: MY0, MY1, MY2 are one pull request (the hull seen from far to near, Alex's "microdetail"). Then MY3 with MY5
(the yard), then MY4 (ports), then MY6 to MY9 as they fit. This follows the first option on the card shown to Alex;
if he picks the inside first, MY7 and MY8 move up to follow MY2.

True is tested on the PC only (standing rule), so each drawing package names its PC check: a fly-in film from whole
to 200 m that fails on a new shader program, on a texture count over 16, or on a jump in brightness at a hand-down.

## 12. Honesty and fudges

| Shortcut | Why | Row |
|---|---|---|
| Districts, blocks, plates, windows and lights below the record are decoration | nobody will author a hull's every hatch; marked "drawn, not kept" as the ground's keyed bumps are | MY-hull-decoration |
| Port counts by a rule from traffic, not from a designed interior | the count and sizes are facts; which plot holds which is a keyed draw | MY-port-rule |
| The cut-open bands are sized from sums, not from a plan | the ruling against deck plans | MY-section-bands |
| A garden is one box with a mean climate | inside-out ground waits for 4.1 | MY-garden-box |
| A scaled part keeps its small-scale shape | a 30 km dish would not be a 3 m dish made larger; the strength verdict belongs to the record, and says so | MY-scaled-parts |

## 13. Risks

1. **The record is not settled.** The sheets need each shape's sizes and hollows from it. Kept small by agreeing the
   join early (done 27 Dec) and by MY0 waiting for its branch.
2. **Shimmer.** Fine regular detail far away is the classic cause of crawling pictures. `plating.ts` fades by pixel
   size; the coarser tiers must too, and the fly-in film is the check. This is the most likely thing to need rework.
3. **Shadows at this size.** Near shadows from far casters (a dish 20 km off) may not fit `shadow-fit.ts`. Fallback:
   analytic shadows of the placed features only, which are few.
4. **Depth.** Relief standing metres off a hull that is 100 km away in the same picture strains the depth buffer; the
   app's reversed depth should cover it (not checked for this case).
5. **Phones (WebGL2).** One more full-screen rule. The governor's pixel threshold already drops the fine tiers first;
   a phone may see districts and lights only.
6. **A second way of drawing built things.** Ships are meshes and megastructures become tiles. The line between them
   is the record: a construct with a `form` is tiles; anything else is a mesh. Features and near pieces are meshes on
   both sides, from one parts code. It is the ground's mechanism reused, not a third system.
7. **Kernel size.** Under 100 KiB in all by estimate, but the kernel is near its limit, so MY4 and MY8 each measure
   before and after.
8. **Look-alikes.** A grey ball with a dish invites a copy of a film's design. Our templates avoid it (section 10)
   and the store's rules for fan content already cover what users publish.
9. **MG14.** Flying inside depends on work this track does not own and that is set for 4.1.

## 14. Questions for Alex, each with a recommendation

State, 28 Dec: Alex chose "Hull and ports up close" on the card (27 Dec 23:54), which is the order in section 11. The
coordinator took questions 1, 2, 4, 6, 7 and 8 as yes on the recommendation (easy to change later) and put 3 and 5 to
Alex; those two are open.

1. **A third tab in the Shipyard named "Megastructures", beside the ship builder and the Base yard?** Recommend yes.
2. **Generated ports are real docking places for any ship that fits, as many as the rule gives, with only used or
   named ones kept in the file?** Recommend yes.
3. **In 4.0 the inside is the cut-open picture plus a garden with an honest average climate; flying about inside with
   weather waits for 4.1 with the inside-out ground you already agreed?** Recommend yes.
4. **Generated detail is marked as decoration, and a GM can pin any district or port so a re-roll keeps it?**
   Recommend yes.
5. **The armed station ships as "Bastion", our own design, with its dish a real emitter with a real power figure?**
   Recommend yes; the name is yours to change.
6. **Ports on a turning hull: offer the ones on the axis now, and ask the attach thread to add matching a turning port
   later?** Recommend yes.
7. **Design for the largest sizes (a band at 1 AU) from the start, but test first on things up to about 1,000 km?**
   Recommend yes: the chained tile keys cost nothing extra and avoid a rewrite.
8. **Part-by-part building of a megastructure stays out, except for placing and making features?** Recommend yes, as
   you said on 27 Dec.

## 15. Not in this design

- The megastructure record, its strength, place, climate effect and plain shapes (the other thread's).
- Stellar engines and terraforming gear (other threads).
- Weapons fire, damage to a megastructure and wrecking one (the destroy-ships work and interior sites design hold the
  pieces; a later join).
- Deck plans.
- Any change to code. Nothing in the repo was changed for this note.

## 16. What was and was not checked

Read directly at `7969884c4`: `station-design.ts` (the `mega` verdict), `plating.ts` (head and types),
`part-form.ts` (head and limits), `berth.ts` (head and exports), `base-maker.ts` (head and exports),
`gpu-space-built.ts` (head), `ground-clipmap.ts` (head), `compound-layout.ts` (`MountPlace`), `station-sums.ts`
(docks), the megastructures design (1 to 6, 7.4, 8, 10.8 to 12, 14 to 16A), the interior sites design (1, 4, 12),
the one render engine design (2, 8, 16.2), the ground design (head and section 1), `rendering-rules.md`, YD12a and
HZ3 logs, START-HERE.

Not checked: the megastructure record's code (not pushed yet); whether surface and climate code takes the ground's
shape as an input; how many tiles the ground draws a frame; `shadow-fit.ts` with far casters; reversed depth at this
range; the vegetation ops a garden would call; every number in section 11.
