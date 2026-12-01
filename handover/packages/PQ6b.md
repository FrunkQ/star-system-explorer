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
- **Kernel** (`sse-surface` atlas.rs, `ice_ground::under_air_optics`): under air, bare basalt and regolith take the
  row's 550 nm reflectance, 0.092, in place of the regime's number. The airless path is unchanged.
- **Each world's record says its rows** (`surfaces[].ground`: `airless`, `rows`, `why`), so the picture reads the
  same naming the kernel used (`ground-optics.ts` `groundRowsOf`, remembered by address for finer tiles).
  `ground-rows.json` stays as the airless fallback; a test holds it equal to the pack's `ground.airless`.
- **A powder stain is laid on whole** (`stain-look.ts` `stainHue`): a row whose k was retrieved from a measured
  powder's reflectance (`grain_um`, the Martikainen rows) reproduces that reflectance at that grain, so it is mixed
  in by area, brightness and all, as Io's measured sulphur already was. A film's intrinsic index (tholin) stays a hue.
  True's note says "(its measured powder's reflectance)".

## What it gives (kernel run on catalogued Sol, main of 1 Dec plus this change)

Bare ground as drawn (level-0 tiles, after ground rows and stains), linear reflectance at 650, 550 and 450 nm, beside
the kernel's mean tile albedo:

| World | Drawn (650, 550, 450) | Kernel albedo | Stain | Before |
|---|---|---|---|---|
| Mars | 0.332, 0.156, 0.107 | 0.092 | rust 100% | kernel 0.300; rust a tint at that brightness |
| Venus | 0.240, 0.141, 0.098 | 0.130 | rust 49% | kernel 0.800 on every bare sample |
| Earth (land) | 0.356, 0.223, 0.146 | 0.280 | rust 45% | unchanged kernel; rust now laid on, so redder |
| Moon | 0.139, 0.121, 0.102 | 0.122 | none | unchanged |
| Mercury | 0.152, 0.132, 0.112 | 0.133 | none | unchanged |
| Io | 0.277, 0.254, 0.138 | 0.110 | sulphur 21% | unchanged |

Venus's kernel mean is above 0.092 because its sediment patches (no row yet) keep the regime's 0.8, and show pale on
the globe. No climate or temperature sum reads tile albedo (the climate takes each world's Bond albedo), so no
temperature or heat-flow guard moves.
MMS-2 at its 36 µm grain is 0.335, 0.155, 0.108; Mars's bright regions are near 0.3 in the red and 0.15 in the green.

## Checks

- `sol_tests.rs` `bare_ground_under_air_is_measured_rock` (absolute: Mars and Venus bare rock 0.092 ± 0.002; the Moon
  between 0.10 and 0.16; Mars's record names `basalt-fresh`, the Moon's `lunar-soil-mature-mare`). Red with the change
  removed: "Mars: bare rock 0.30000000000195925".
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
- **The kernel's albedo leaves out stains' own brightness** (fudge `pq6b-stain-brightness-not-in-kernel`): drawn
  Mars is 0.155 at 550 nm where its tiles say 0.092, as Io's sulphur already was.
- **Mars is one even ochre.** Its rust coat is one share for the whole world, so the dark regions (where wind sweeps
  dust off the basalt) are not there. That needs a coat that varies by place; the dirty ice design's top layer
  (PQ10a) is the same mechanism.
- Mercury still reads lunar highland soil; its real darkness is carbon (graphite), which the kernel does not hold.
