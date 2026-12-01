# PQ6: rust from the world's own iron, in its measured colour

Track PQ (picture quality of worlds), package 6 of `handover/status/picture-quality.md`. Asked for by Alex on 1 Dec 2026
(the photo match: "planets are still the wrong colour"); Mars came out grey with blobs instead of red. Built by the
thread "Make Mars red from its physics"; the guide thread "Guide making worlds look real" judges it against
`mars-viking-global` and `mars-2003-close-approach`.

## What was wrong (three causes, all found in the code and the papers)

1. **The rust read a grey soil.** The kernel's `ferric-oxide` stain named sheet row `mgs-1`, the Mars Global Simulant.
   Martikainen et al. 2023, the paper the row's optics come from, say MGS-1 is "dominated by gray-colored material"
   (section 2) and that its spectrum is too flat against the Martian regolith seen by NOMAD; of their three simulants
   only MMS-2 matches it (section 5.3). Full text read 1 Dec.
2. **The stain was drawn at the wrong grain size.** A stain's hue is a layer of its grains (Hapke's equivalent slab).
   Stains were drawn as 1.5 µm grains, the size of Mars's airborne dust. But the simulants' k was retrieved from the
   reflectance of 20 to 40 µm sieved powder (effective radius 17.6 to 20.8 µm, their Table 2), and such a k reproduces
   the measured powder only at that size. At 1.5 µm every simulant drew near-white and colourless, whatever its k.
3. **Nothing said how much iron there was to rust.** Every rocky world under an oxidising air got the same full
   coat. Earth's dry ground would have gone Mars-red as soon as causes 1 and 2 were fixed.

## What changed

- **New block `sse.surface.rust_iron_share`** (`packs/base-physics/formulas/surface.json`): the rock's FeO from the
  iron its core did not take (the redox block's mass balance: bulk iron 0.32, core iron 0.85), and how strongly fully
  rusted ground takes the measured rusty soil's colour, the rock's FeO over the sample's (MMS-2, 18.4 wt%, Martikainen
  Table 1), at most 1. Earth 8.3 wt% (pyrolite 8.05), so 0.45; Mars 19.6 wt% (models give 13.7 to 18), so 1; a core
  that took all the iron (Mercury) leaves nothing. The stains run it (`stains.rs` `rust_iron`), so the share is
  coat × strength, and the stain's "why" says the FeO and the strength. One mechanism, read from the core's share:
  no world, class or regime is named.
- **The rust reads `mms-2`** (`stains.rs` `RUST_ROW`).
- **A powder-retrieved row carries its grain size** (`grain_um` on the three Martikainen rows, twice the effective
  radius; `scripts/optical_rows.py`), and the renderer draws it there (`stain-look.ts` `stainHue`, `ground-optics.ts`
  `rowBands`). Intrinsic n,k rows (tholin, hematite) keep the 1.5 µm stain size.
- **The stain line is said in True's note** (`true-air.ts` `readTrueFace`, `stainNote`): "Its ground: ferric oxide
  100%; colours from the data sheet's measured optics."

What it draws (hue only, on the ground's own brightness, as before), from `stainTexel` on the sheet's rows:

| Ground before | Stain share | After (sRGB) |
|---|---|---|
| lunar highland soil row, as Mars's regolith (118, 115, 105) | 1.00 | (149, 105, 84), ochre |
| lunar mare row, as Mars's basalt (80, 76, 72) | 1.00 | (100, 70, 55), darker red-brown |
| palette granite, Earth's continents (150, 132, 112) | 0.45 | (161, 128, 106), tan-orange |
| palette sediment, Earth (176, 152, 108) | 0.45 | (187, 148, 111), tan |

The stain's hue (linear, luminance 1) is (1.75, 0.83, 0.52): red at 3.4 times blue. Pathfinder's bright soils have red
(750 nm) over blue (440 nm) above 2.5 (Bell et al. 2000, Table 5).

## Checks

- Rust: `stains_tests.rs` `rust_shows_by_the_iron_the_core_left_in_the_rock` (absolute: Earth FeO 0.0834, Mars 0.196,
  Mars strength exactly 1, Earth between 0.4 and 0.5, a 0.69 core gives 0); the Mars test now expects `RUST_ROW`.
- Block examples in the formula file (four cores: 0.325, 0.24, 0.69, 0).
- Renderer: `stains.test.ts` "PQ6": MMS-2 at its grain red over twice blue; the same k at 1.5 µm near-neutral (blue
  over 0.6 of red), which is what main drew; MGS-1 grey even at its own grain; a grey ground turns red, Earth's tan
  less so.
- Goldens: see the PR; no golden was blessed by hand.

## Not done, handed back

- **The bare ground under the rust is still lunar soil** (`ground-rows.json`: regolith and sediment read mature
  highland soil, basalt reads mare soil), drawn mature on a world whose air stops space weathering. The plan asked
  for "the right bare-ground row under it". It needs a measured spectrum of Martian (or terrestrial basaltic)
  ground; RELAB, the USGS library and PDS could not be reached from the cloud machine, and Bell et al. 2000 give
  band ranges, not a spectrum. So Mars is about as bright as the Moon's highlands, darker than the real planet's
  bright regions (about 0.3 at 750 nm).
- **Earth's rust is per world, not per rock.** Granite holds far less iron than basalt; the strength here is the
  mantle's FeO for the whole world. Per-tile stains would carry it (fudge row `pq6-rust-iron-strength`).
- **One rusty soil for every world** (fudge row `pq6-one-rust-soil`): a wet world's rust is goethite-rich and
  yellower, a dry one's hematite-rich and redder.
- **Not seen on screen.** The cloud machine's software GPU leaves True blank; the colours above are from the sums, not a
  screenshot. Thirty-second eyeball list for Alex or the guide: open Sol in True; Mars should be ochre with darker
  brown plains, not grey; Earth's deserts tan to orange, not red; the note under True should start "Its ground:".
