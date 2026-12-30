# YD12a: hulls less perfect

Thread "Make ship hulls less perfect", 27 Dec 2026. Alex, that day: 13:07:11 "if we can have the hulls looking dirtier with
more "detailing" that would be great"; 13:07:30 "not literal dirt - just less perfect"; 13:08:01 "realism - a roughness and vary of
texture maybe". Built on PR 1397; merges after it.

## What was wrong

- A craft in space never wore its livery: no plate, bands, number or tiles, only bare skin and paint. The Shipyard and the
  ground view did.
- Panels differed only in colour, never in shine or lie, and vanished as soon as their seams were under a pixel.
- A mottled grime layer stood in for detail, and textures ran in chevrons and streaks over balls and tapers.
- Paint on foil stayed metal, so a painted tank looked near black.

## Done

- `materials/plating.ts` and `plating` on `sse.material/1` (design note: SSE4-material-library.md, Plating). Used by white paint,
  blanket, gunmetal, armour plate and base walls in `packs/base-ships`, and heavy plate in the Mothership ships.
- `dress.ts`: one dressing for the Shipyard and for craft in space, which now wear their livery. Paint moves with a part whose
  state moves it.
- `metreUVs`: turned pieces run along their outline and round their widest, so plates on a ball narrow to its poles as gores do.
  Each part starts at its own place in the plating. A turned piece's flat ends are plated across.
- Foil is laid in sheets, so a stock ship's bare tanks show panels.
- `scripts/trailer/craft.mjs`: any pack craft drawn alone and timed, with no app and no kernel.
- Shipyard, Paint tab: "Hull wear", New to Battered, kept in the build's `looks.livery.wear`. "Make a texture" no longer drops the livery.
- Real craft and assemblies are drawn as new, with no hatch or vent made up (`lookOf`, `AS_NEW`).
- No mass, figure, coating or kernel code changed.

## Cost

On the RTX 4070 (WebGPU, one ship alone, middling ms a frame, before to after): a whole ship at 1080p 0.9 to 1.1 became 1.1 to 1.8;
a hull filling 1080p 1.8 to 2.4 became 2.4 to 3.7; a hull filling 4K 7 to 8.7 became 8.7 to 13.9. Part of it is the livery that space
never drew. Two savings then took 4 to 8% off (the worst 4K close-up 13.7 to 12.5): six noise lookups a pixel for eight, sharing their
hashes, and `solid()` in `gpu-material.ts`, since three worked a hull's whole paint out again at every pixel of its shadow map.
The quilting, the finer shadow and the fixes after round 1 then put 3 to 5% back at 4K (89a8b301: Hail Mary 8.75, Metamorphosis 13.76,
Dunlin 10.78; at 1080p 2.2, 3.3 and 2.8). No texture is added by
plating; a livery's number uses one.

## Critics

Round 1, two blind critics on twelve PC frames of a pass along the Hail Mary (29eed1a8): awe 3 and 3, interest 4 and 4. Both liked the
gold bands, the truss's shadow and the camera. Both named, and now done:
- a shadow's edge in steps: `shadow-fit.ts` points the shadow picture at what is in view, not at the whole ship;
- close modules like plastic drums: a blanket is quilted, with a stitched hem and snaps; windows are round panes in frames, not bars;
- rims showing their flats: 40 sides for 24 in space.
Left: the empty black sky and nothing to judge size by are the script's, which draws a ship alone. Lamps like glass balls
(`lamp-glare.ts`) and a solar wing with nothing to reflect are not this package's.

Round 2, two new critics on 89a8b301: awe 4 and 4, interest 5 and 4. Both liked the quilting, the gold bands and the truss's shadow.
Both named, and now done:
- windows as flat cream discs: `rooms.ts` works out, per pixel, the room each ray of sight goes into, some lit and some dark
  (`rooms_m` on a material). `paneUVs` gives each pane a room of its own, or a long strip a row of them;
- a toothed shadow edge: three's filter takes five looks turned by a pattern of the screen; `shadow-soft.ts` is an even 5 by 5 tent;
- lamps like glass balls: a glow took 3.4% of the picture's height at any distance; it now goes by its light and distance.
Left: tank fittings that look printed on; the dark solar wing (the historic craft thread's); the empty sky, which is the script's.

## Slivers on the Rock Hopper's claw

Found by "Give ships faces driven by physics": bright and black triangles on the claw's tip. A brushed metal shines along the way its
surface is laid out, and three things laid a flat face out in pieces:
- `prismBody`: a tapering wall's two halves were drawn out differently (the claw). A flat wall now lies in true metres;
- `metreUVs`: a facet half way between two planes was torn across both by rounding. `byFacet` gives each facet one plane;
- `flatEnds`: a flat end took its light half round the rim's corner. It now faces one way.
All pack designs were then searched for corners whose light disagrees with their facet: what is left is softly turned shoulders on
lathe work, and the inside skins of open shells, drawn from both sides.

## Close up on the RTX 4070 (28 Dec, main at a2416693)

The toothed shadow edge is gone and portholes look into rooms. Two faults showed close to the hull, and are mended:
- joints in the rooms behind cockpit glass trembled. The way a room runs was worked out from a pixel's neighbours, whose step close up
  is hardly more than rounding. A pane now carries it, as its `tangent` (`paneUVs`), and joints are as soft as a pixel;
- a hull sloping toward the eye cut a lamp's glow flat. A lamp now knows the way its hull faces (`out`), and its glow stands as far off
  as that slope needs (`clearOf`). A glow half behind the hull's own edge is right: its lamp is past the edge.

Timed again in rounds taken in turn, card at full power: 89a8b301, this with all since, and this without the tent filter. A hull filling
the view, ms: 1080p 1.8 to 2.6, now 2.3 to 3.0; 4K 6.9 to 10.1, now 8.0 to 10.8. The filter is about 0.5 at 4K at most and nothing to
measure at 1080p. The rest came with the other ship work joined in PR 1397 or since; which part of it was not looked for.

## Running lights by plane standards (29 Dec)

Alex: "use plane standards they look like xmas trees with so much red and green. top white? bottom orange beacon??", then, on a first
picture, "rows of the same colour are RIGHT - long boats have multiple sets. the number of lights slider will have full regular rows
of each light - quite dense at HIGH, but sparser and more irregular as the slider drops - have it defaul to mid point", "as real life".
`running-lights.ts` has a row for each kind, one colour to a row: red to port and green to starboard, each seen only in its own 110
degrees (`arc`, `shownFrom`), white low on both sides, white beacons on top, orange beneath, and one white light aft. A full row is
regular, a light about every 2.5 m (at most 36). The slider lights its places in a fixed order (`lightingOrder`), so a lamp never moves
as it drops, and what is left is irregular but not bunched; it goes as the slider's square. Its middle is the default. A design that
says a setting keeps it: in the packs that is 0, no lights, on real craft, the For All Mankind ships and the beetle. A base saved
with the old 0.1 is sparse.
Stations have no port or starboard: beacons and white only. Rules read through a search of the published text (14 CFR 25.1385, 1387,
1391, 1401), the site itself being out of reach. Left: seen from the ground, a side light shows all round (`Surface.svelte` and
`gpu-surface.ts` were held by another change).

## Owed

Nothing. Left as they are: tank fittings that look printed on, and a cockpit's panes whose rooms do not meet at the fold.
