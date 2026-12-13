# SSE4: standing rock and cliff faces (GU13, 10 Dec 2026)

Second producer of the one solids slot (`SSE4-ground-openings-and-passages.md`), after caves. Alex, 9 Dec 2026, on
whether ledges and wall blocks were enough: "If we are doing caves anyway - why not the more featured?" So overhangs,
arches, hoodoos and cliffs are true 3D, through the same slot as caves, and appear only where the physical state
makes them.

## The rule

A landform whose steepest side passes the table's `solids.cliff_from_deg` (55°) is **rock with real faces**: a height
map stretches steeper sides and cannot lean out over anything. One `solid` rule on a landform row says how it stands:

- `form`: `standing` (a closed footprint: tower, stack, hoodoo, butte, fin) or `face` (a step's face);
- `thick`: the footprint's thickness along its facing over its width (1 round, under 1 a fin);
- `cap`: the hard bed's thickness as a share of the height;
- `soft`: the band of height where softer rock wears back under it;
- `wear`: how far that band has worn, as a share of the reach the cap holds up.

The kernel works out the rest (`crates/sse-surface/src/solids.rs`, sent as `Placed::solid` in the ground read):

- **Overhang**: the cap left reaching out over worn rock is a cantilever under its own weight. Its longest reach is
  `√(σ t / (3 ρ g))` for a bed `t` thick, density `ρ`, tensile strength `σ`, gravity `g`. The wear drawn is a keyed share
  of that, so an overhang never passes what its rock holds and reaches further on a small world.
- **Arch**: where a fin is thin enough that the band wore in from both faces until it met, the cap spans a gap held at
  both ends, at most `√(2 σ t / (ρ g))`. An arch is what a worn-through fin becomes, never a row of its own.
- **Face**: a step steeper than the cliff angle, with the same undercut at its soft band.
- `ρ` and `σ` are the sheet's, named per ground material in `solids.rock` (no number typed in the table). A material
  not named there (regolith, ash, cloud) is not rock that stands and makes no solid.

Rows with a solid rule: `sea-stack` (wave notch at the foot), `karst-tower` (foot notch), `butte`, and three new rows:
`hoodoo`, `rock-fin` (arches emerge from it) and `cliff-band` (a caprock step). All new rows stay under the size the
kernel stamps into its heights, so the core golden does not move.

## Drawing and walking (`packages/renderer/src/ground-standing.ts`)

- Standing rock is one mesh of rings round its footprint, drawn instead of its stamp in the height map. The ground
  goes on under an overhang, so nothing is cut from it.
- A cliff face keeps its stamp for the land above and below, takes its steep band out of the drawn ground as a hole,
  and fills it with a true face, undercut at its soft band.
- Every piece of rock is a `Block` in the solid record. `blockedAt` stops the walk going into rock, lets it pass under
  an overhang or arch that clears a body, and `standAt` stands it on a top once it is up there.
- All landform solids at a site are one mesh (one draw).

## From the beds, in the ground's material (11 Dec 2026)

- Where the place has rock layers (GU3e), `solids.rs caprock` reads the beds with `ground::bed_at` (mirrored by the
  renderer's `ground-beds.ts`): the topmost hard bed in the feature is its cap, its top the feature's top (soft beds
  above a caprock do not stand); the soft beds under it down to the next hard bed are the band that wears back; the
  undercut is scaled by the beds' hardness contrast, so even rock wears evenly and no hard bed means no cap.
- True draws standing rock in the baked ground's own material (`renderer/src/gpu-standing.ts`, inside the ground's
  GPU): the rock face its ground shows where steep (CLIFF_OF through the reflectance table), from the shared kit with
  hex tiling, along and up faces and from above on tops, its relief and texel horizons shading it; lit by the one
  reflectance model, the sky over each face, bounced light and the shadow picture, which the rock also casts into.
  The structure is the kernel recipe's at each vertex once level 0 is baked (before then, the rock's material's).

## Not yet

- Cliffs in the kernel's own heights (canyon walls at the fact floor and above, GU3b's stamped scarps) are still a height
  map: the same face producer could take them once the drawn ground reports its steep bands.
- Rock coloured per bed, caps and arches carved by more than one band, rockfall blocks at the foot as rocks (GU5), and
  a rounded arch lintel.
