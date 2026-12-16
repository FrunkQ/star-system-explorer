# SSE4: openings and passages in the ground (GU10, 6 Dec 2026)

Addendum to the ground up close design (`SSE4-ground-up-close-design.md`, section 4.1 "Caves"). Alex, 6 Dec 2026:
caves become physical now, "topology NOW features Later": the shape of every cave is a kernel fact, the ground has
real openings, walking in works in principle; drawing interiors well and things to find wait. "Ensure anything is
extensible": new cave kinds and new 3D pieces come as data, not code.

## The rule for every ground package

The drawn ground is a height map (GU2's clipmap). It cannot hold a hole, an overhang or anything under it, and no
ground package may try to make it (no bending heights down to fake a hole). Where the ground must be truly 3D, it
hands over to a **solid** through one slot (`packages/renderer/src/ground-solids.ts`):

1. **Holes.** A solid lists where the height-map ground is removed: strips along a line, or discs, in site metres.
   The ground's fragment stage discards exactly there (`gpu-ground.ts`: every hole, a grid over them listing the holes that reach each cell, `holeGridOf`). Any later
   ground layer (materials GU4, rocks GU5, living cover, landing marks) is drawn by the same ground and so is cut
   by the same holes for free: never scatter onto, or stamp across, a hole.
2. **Its own surfaces.** A solid brings a mesh in the site's frame that meets the ground at the edge of its holes.
   Its walls reach a little above the ground they meet and face inward, so they never show from outside.
   It meets the ground as drawn, not as built: the ground draws only as fine as the eye's height allows and the
   levels differ, so its vertices on the ground move onto the drawn ground and the rest follow in proportion down to
   the floor (`followGround`, called by the ground draw when which levels draw over it changes).
3. **Standing inside.** A solid lists straight pieces with a floor at each end, a height, and whether each is open
   to the sky. `standAt` is the one place the walk asks where feet come to rest: on a floor inside when already
   under its roof, through an opening when over one, on the ground otherwise. A wall higher than a step stops the
   walk; out onto the ground only where it is a step away (a mouth, a ramp).

Caves are the first producer. An arch, a sea stack's undercut, ground inside a megastructure, or later floating
rock (Alex: "a good future thought", not now) would be other producers of the same record.

## Caves as one passage mechanism (kernel)

- A passage (`crates/sse-surface/src/caves.rs`) is a fact: path, width, height and floor at every node, the rock it
  runs through, and its **openings** in three forms, the only ways a passage meets the ground: **trench** (a run of
  fallen roof), **shaft** (down from the ground at one node), **portal** (a sideways mouth under an overhang).
- Two sources feed one tracer: lava fields' tube envelopes (S14a, unchanged in where and how many) and the landform
  table's **passage rows** (`"shape": "passage"` with a `passage` rule: widths at Earth's gravity scaled by 1/g,
  height over width, roof over the start, floor grade, start shaft, end mouth, shafts per km, rock). A new cave
  kind is a row. First rows: `solution-cave` (soluble wet ground, GU3's soluble lookup) and `ice-cave` (ice whose
  summer melts). Each runs downhill while its row's `where` holds; its floor reaches daylight at a mouth where the
  land falls below where it began, else it ends blind.
- Placement is the landform table's keyed draw on cube-face cells (`row_cell_km`, 2 km), passage rows only, so a
  cave is a pure function of place. Ids follow the one feature identity scheme (thread "Label generated landforms
  for maps"): `<row>@<face>.<level>.<i>.<j>`, and `lava-tube@<field>.<i>.<j>.<t>`.
- Op `survey_caves` returns both; caves version `surface-caves-v2`.

## What is not here yet

Interiors drawn well (cross-sections per kind, wet rock, formations, lamps, light bounced in), things to find, a
cave's own label from the shared labeller (waits on that thread's function), sublimation caves and other ices,
caves that branch or connect. Fudge rows GU10-*.

## An open cut's shape and light (GU10b, 14 Dec 2026)

An opening is shaped from the place, never by kind: the loose top layer slumps back to the rock's broken edge at its
angle of repose, the fallen roof lies on the floor as rubble (swollen, heaped at the same angle, sloping down to each
mouth), a run that ends below the ground ends round, where a run meets a standing roof the roof's edge arches round
in plan (the opening narrows to nothing under it, never a straight cut across the passage), and the broken face bends
by the ground's own roughness law.
Rock open to the sky draws in the ground's own material and light (gpu-standing.ts), so the sun and the one shadow
picture reach its floor as they reach the ground; only rock under a roof keeps the cave's scattered-light share.
Fudge row GU10-cave-rims; package log `handover/packages/GU10b-cave-rims.md`.
