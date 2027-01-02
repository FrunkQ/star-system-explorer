# Status: the ground up close (track GU)

Design: `design/SSE4-ground-up-close-design.md`, **accepted by Alex 5 Dec 2026 22:48 UTC** ("All sounds good"). Section 8
lists the packages. Three builders started together on 5 Dec: GU1 (thread "Build the dusty sky at ground level"), GU2
(thread "Build detailed ground down to centimetres"), GU3 (thread "Build ground character and landform table"). Each
builder edits only its own rows here.

What it is, in one line: the kernel's tiles stay the facts to about 80 m; below them a per-place "ground character"
from the kernel, a GPU-baked clipmap round the eye keyed to place, generated materials coloured by measured
reflectance, keyed rocks, and one shared sky with dust and one "between here and the sun" shadow lookup.

| Package | State | Log |
|---|---|---|
| GU1 sky with dust at the ground: Land's sky, sunlight, sky light on the ground and aerial perspective read the shared sky tables (`air-luts.ts`) through `renderer/src/ground-air.ts`, with the aerosols in the weather op's cell nearest the site and a two-lobe grain phase from their size; the weather gives a dry thin-air world its everyday dust (`weather_formations.dust.background_optical_depth`); the eye adapts to what is in view (24 looks, log-average, a key that falls as the light falls) so dusk never draws brighter than noon | done (PR 999, 6 Dec; eye follow-up next PR) | packages/GU1.md |
| HZ1 light through thick haze: light diffuses down through an air several depths thick (`air-luts.ts` `deepLight`), so Titan's ground is lit at midday; same tables for the air from space | built, 26 Dec 2026 | packages/HZ1-light-through-thick-haze.md |
| HZ2 the air under the clouds: a cloud deck is seen, and lights the ground, through the air below it (`ground-weather.ts` `airUnderDeck`), so Venus's sky is orange from the ground | built, 26 Dec 2026 | packages/HZ2-air-under-the-clouds.md |
| HZ3 room for textures: the ground's shader read 17 textures and a real card allows 16, so the near ground was missing in WebGPU; three small air tables share one picture (`air-tables.ts`), and `tests/ui/texture-room/check.mjs` counts them | built, 27 Dec 2026 | packages/HZ3-room-for-textures.md |
| GU2 baked ground | built, PR 998 merged; processor-baked place-keyed clipmap 80 m to 2 cm (ultra 13 levels, 1.68M tris, 6.5 MB, first fill ~120 ms, walk 0.09 ms/frame); GPU frame time not yet measured on a real GPU; next: read read_ground_character and landforms in the bake | |
| GU3 Ground character and the landform table | done (PR 1000, 6 Dec): kernel read `read_ground_character` (tiles packed, points with reasons, site landforms), ground settings `packs/base-surface/ground.json` and the 25-row table `packs/base-surface/landforms.json`, read through the physics in force; area golden `ground` over 13 worlds | packages/GU3-ground-character.md |
| GU3b Big landforms as facts | done (PR 1001, 6 Dec): the landform table's features from the floor tiles' smallest carried size (about 300 m) up are stamped into kernel heights (crates/sse-surface/src/stamps.rs); core golden unmoved, new area golden `landforms`; cinder cones read air pressure, fault scarps take the strength cap | packages/GU3b-big-landforms.md |
| GU4 + GU5 Ground materials and rocks (L2) | done (PR 1010, 6 Dec): generated structure kit and per-place recipes from ground character, colour from the kernel's reflectance, one reflectance law for ground and rocks (Lommel-Seeliger, surge, gloss); Golombek-Rapp rocks keyed to place (`rock@face.c.i.j`, record agreed with the collapse engine), stamped and drawn as shapes near the eye. Also fixed: character tiles never read by the bake, the shader wrap crease (straight lines), rock updates never reaching the GPU, and the True governor judging a 55 Hz screen as slow. GPU on the RTX 4070: no measurable cost | packages/GU4-GU5-ground-materials-and-rocks.md |
| GU10 Caves as real passages | built (PR 1007, 6 Dec): passage rows in the landform table (solution caves, ice caves) beside lava tubes, each passage with its openings (trench, shaft, portal), a label from the shared Labeller, and id `<row>@face.level.i.j` or `lava-tube@field.i.j.t`; the renderer slot `ground-solids.ts` takes holes out of the baked ground (gated by a coarse mask), draws the passage as inward 3D pieces hung from the drawn ground, and the walk stands on its floor; walked into a Moon lava tube headless (180 m below the ground). 9 Dec: no sun under a roof and sun into an open cut only through its opening, so a mouth reads dark (fudge row GU10-cave-daylight); rock closes the step where a passage changes width; shaped rocks (GU5) kept out of openings; the old height-bending cut is gone from Land. Rule for every ground package: `design/SSE4-ground-openings-and-passages.md`. Not yet: rock detail on cave walls, light bounced through the passage itself, an ice cave seen on screen, landing at a feature (Land snaps to 0.01 degrees); caves move onto the one collapse engine in its step R3 | packages/GU10-caves-as-passages.md |
| GU10c Caves seen right | built (thread "Make caves worth exploring", 2 Jan 2027): wide pits open right across, no missing walls, bare rock, real darkness, the lamp lights the rock and comes on going in. Owed: True on a real graphics card | packages/GU10c-caves-seen-right.md |
| GU10d The deepest cave | built (thread "Make caves worth exploring", 2 Jan 2027): each world with wet soluble rock has one record cave, on the GM's list of places, with pits, halls, falls, a river, rock layers and lamps; lamps no longer light the ground twice anywhere. Owed: True on a real graphics card, moving water, showing it to players, the other records | packages/GU10d-the-deepest-cave.md |
| GU10e Caves in ice sheets | built (2 Jan 2027): a cave rule can ask what lies on top, so ice sheets have meltwater caves and floating ice has none. Owed: widths that taper, `sealed` for caves that are not records | packages/GU10e-caves-in-ice-sheets.md |
| GU13 Standing rock and cliff faces | built (thread "Build overhangs, arches and cliffs", 10 Dec): one `solid` rule on landform rows (`crates/sse-surface/src/solids.rs`, `Placed::solid`): a feature steeper than 55° is rock with real faces; overhangs are the cap as a cantilever (reach `√(σt/3ρg)`, strength and density from the sheet), arches where a fin wears through (span `√(2σt/ρg)`); rows sea-stack, karst-tower, butte, new hoodoo, rock-fin, cliff-band; drawn by `renderer/src/ground-standing.ts` through the solids slot (standing rock replaces its stamp, a cliff face is a hole plus a true face), walk blocks (`blockedAt`); area goldens ground and landforms only. 11 Dec (GU13b): cap and soft band from the place's beds (`solids.rs caprock`), standing rock drawn in the ground's own material (`gpu-standing.ts`). Next: cliffs in the kernel's own heights; caves in the same material | `packages/GU13-standing-rock-and-cliff-faces.md` |
| NG1 The near ground sharpens | built (thread "Sharpen the near ground up close", 26 Dec): the kernel's own ground colour in every ring, one grain picture at every distance, rock and mantle apart, far land's shadows, sky light by slope, rocks with broken faces | packages/NG1-near-ground-sharpens.md |

## Agreed between GU2 and GU3 (5 Dec 2026)

- One place hash for kernel and shader: lowbias32, seed FNV-1a 32 of the body address (the read's `seed_text`), keys
  folded `h = mix(seed ^ 0x9e3779b9)` then `h = mix(h ^ n)`; a unit number is `(h >> 8) / 2^24`. Test vectors in
  `crates/sse-surface/src/ground_tests.rs` and `packages/renderer/test/ground-clipmap.test.ts` must agree.
- Ground character names as GU2's `GroundDetail`; packed tiles carry each channel as whole numbers
  (`sse_surface::ground::CHANNELS`, 0xFFFF and 0xFF for none); absent means draw nothing.
- Landform record: row, shape, x_m, y_m, lat_deg, lon_deg, size_m, height_m, facing_rad, softness, cell, class; profiles
  are `landforms::profile`.

## For the builders after GU1

- `gpu-surface.ts` offers three light functions for anything drawn at the ground (GU2's clipmap uses them through
  `groundLight`; GU5's rocks, the lander): `sunLightOn(n, p)`, `skyLightOn(n, p)` and `throughAir(lit, p)`, with `p` the camera-relative position
  (`positionWorld`; the eye sits at the origin). Keep those shapes; agreed with GU2 on 5 Dec.
- GU6 (cloud and ring shadows) multiplies `sunT(p)` by its lookup; the sky's own march (`scatter`) is where sunbeams
  through broken cloud would go.
- System True's air shell (`gpu-air-shell.ts`) still uses the grey haze lobe; the two-lobe phase is on `AirShape.haze.phase`
  for it to read.
