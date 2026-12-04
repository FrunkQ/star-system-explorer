# PQ6b: bare ground from each world's own rock, rust in its own brightness

Track PQ (picture quality of worlds), follow-on to PQ6 (`handover/packages/PQ6.md`). Alex, 1 Dec 2026: "Mars having
moon soil. Is that on plan to fix?" PQ6 had handed back that the ground under Mars's rust was still drawn from Apollo
soil rows. Built by the thread "Colour bare ground from each world's rock"; the guide thread "Guide making worlds look
real" judges it against `mars-viking-global` and `mars-2003-close-approach`.

## What was wrong (found in the code before changing it)

1. **Every rocky world's bare ground read the Moon.** `packages/renderer/src/ground-rows.json` named Apollo soils for
   regolith, sediment and basalt on every world, airless or not.
2. **Under air, brightness was one hand-set number per regime.** `atlas.rs` used the sheet's optics only on airless
   worlds; a world with air kept its regime's `albedo` pair from base-surface. Mars's stagnant lid gave 0.300 at every
   bare sample, Venus's episodic lid 0.800 (its ground is dark basalt; 0.8 is its clouds' number).
3. **Rust was a tint, not a coat.** The `ferric-oxide` stain (MMS-2) moved the ground's hue but kept the ground's
   brightness, so how bright Mars looked came from points 1 and 2, not from its rust.

## What changed

- **One naming, in the pack** (`packs/base-surface` `ground`): which sheet rows each material reads, `airless` (the
  Apollo soils, as before) and `under_air`. Under air small impactors burn up and nothing weathers the ground by space
  (SW1 already stops there), so bare ground is rock: a lid's crust and its lava plains are mantle melts, basalt, and
  its regolith is broken basalt. Both read a new sheet row, `basalt-fresh` (USGS splib05a Basalt_fresh BR93-46B,
  absolute reflectance, read from the library's ASCII file in the built-in browser on 1 Dec; `scripts/optical_rows.py`
  `rock_rows`). A material with no row keeps the regime's number and the palette's hue (fudge row).
- **Kernel** (`sse-surface` cover.rs `Layers::sample`, `ice_ground::under_air_optics`): rebuilt on main of 4 Dec,
  after PQ19's dust mantle. Under air, rock the wind sweeps bare of its mantle now takes the `under_air` row's 550 nm
  reflectance, 0.092, where PQ19 had it read an airless world's space-weathered Apollo soil (0.136 basalt, 0.25
  regolith). Mantled ground keeps the regime's number, as PQ19 left it. The airless path is unchanged.
- **Each world's record says its rows** (`surfaces[].ground`: `airless`, `rows`, `why`), so the picture reads the
  same naming the kernel used (`ground-optics.ts` `groundRowsOf`, remembered by address for finer tiles).
  `ground-rows.json` stays as the airless fallback; a test holds it equal to the pack's `ground.airless`.
- **A powder stain is laid on whole** (`stain-look.ts` `stainHue`): a row whose k was retrieved from a measured
  powder's reflectance (`grain_um`, the Martikainen rows) reproduces that reflectance at that grain, so it is mixed
  in by area, brightness and all, as Io's measured sulphur already was. A film's intrinsic index (tholin) stays a hue.
  True's note says "(its measured powder's reflectance)".

## What it gives

The first build (1 Dec, before PQ19) measured Mars drawn at 0.332, 0.156, 0.107 (650, 550, 450 nm) where fully rusted;
the Moon, Mercury and Io unchanged. On main of 4 Dec the rust lies on PQ19's dust mantle only, so mantled Mars is drawn
as MMS-2's own reflectance and swept rock as fresh basalt (0.092). No climate or temperature sum reads tile albedo (the
climate takes each world's Bond albedo), so no temperature or heat-flow guard moves.
MMS-2 at its 36 µm grain is 0.335, 0.155, 0.108; Mars's bright regions are near 0.3 in the red and 0.15 in the green.

## Checks

- `sol_tests.rs` `bare_ground_under_air_is_measured_rock` (absolute: Mars's and Venus's swept rock 0.092 ± 0.003,
  Mars's mean at least 0.05 brighter; the Moon between 0.10 and 0.16; Mars's record names `basalt-fresh`, the Moon's
  `lunar-soil-mature-mare`). Red with the change removed: "Venus: swept rock (0.5085539790370729, 0.136)".
- `stains.test.ts` "PQ6b": MMS-2 laid on as a powder at 0.335, 0.155, 0.108 (absolute); fully rusted dark and bright
  rock come out identical; tholin stays a hue. Red with the powder branch removed.
- `ground-optics.test.ts` "PQ6b": the fallback naming equals the pack's; a record's rows win and are remembered.

## Not done, handed back

- **One basalt for every world** (fudge `pq6b-one-basalt`): how dark basalt is should follow its iron (Mars about 18%
  FeO, Earth about 10%) and its grain size. BR93-46B has no chemical analysis, and no Martian basalt or dark-sand
  spectrum was reached. Next: a short table of measured basalts with their FeO, read by `rust_iron_share`'s
  `rock_feo`. Note that block's FeO is wrong for the Moon (bulk iron 0.32 is Earth's; a 1.5% core gives 40% FeO), so
  it needs the world's own bulk iron before it drives any colour.
- **Granite and sediment under air** keep the regime number and the palette (fudge `pq6b-ground-without-a-row`):
  no granite or sand spectrum was reached. Earth's land is unchanged by this package.
- **The kernel's albedo leaves out stains' own brightness** (fudge `pq6b-stain-brightness-not-in-kernel`): mantled
  Mars is drawn at MMS-2's 0.155 at 550 nm where its tiles say the regime's 0.3, as Io's sulphur already was.
- **Venus's mantled ground** keeps its regime's 0.8 (its pale patches), as PQ19 left it: a dust mantle's own
  reflectance under air is not in the kernel.
- Mercury still reads lunar highland soil; its real darkness is carbon (graphite), which the kernel does not hold.
