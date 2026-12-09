# RC1 to RC3: rocky-world clouds carried by the giants' folds

Alex, 6 Dec 2026, "Yes to all" (cmsg_01GfHXPYo5jriztTyorb19BH6JhHRPXpXd6HojCek6VSKE) to the architecture proposals,
proposal 3 "rocky clouds by stirring" (design `handover/design/SSE4-rocky-clouds-by-stirring.md`, all three questions
answered as recommended): the quick closed-form folds, one deliberate weather golden reset, trace stays for giants.

## What it does

- **RC1, a flow for any world.** `crates/sse-weather/src/folds.rs`: `Turning` (any world's vortex: life, radius of
  peak wind, peak wind, where it is on a day), `place_back` (back along the row by the zonal wind, then about each
  turner, latest born first, at the middle of its acting time; Gaussian vortex, taper 2.5 to 3 radii; area kept), and
  `FlowTable`, the giants' `CarryTable` common part under the same names. `Rules::flow_table` builds it;
  `want: "carry"` answers a rocky world with it (a giant still gets its own table).
- **RC2, the kernel carries the synoptic field.** `synoptic::scatter` reads its noise at the place each layer's cloud
  came from: two field slices, each carried from its own start (ages 0 to two renewals), round the day's cyclones and
  tropical cyclones (`formations::turners`, core 0.45 of the system's size, the imprint's own core). Renewal is the
  largest eddy's turnover time (`synoptic::eddy_scales`, half the Eady wavelength over the cyclones' peak wind,
  Tennekes and Lumley 1972): Earth 1.2 days. Storms now honour the spin's sense (sense and steering for retrograde
  worlds) and move smoothly between track points (`formations::position_at`, twin `weather.ts` `stormAt`).
- **RC3, decks drawn by the folds.** `packages/renderer/src/deck-folds.ts` writes the fold once over `FoldOps`, so the
  processor (`FOLD_NUM`) and the GPU node (`FOLD_TSL` in `gpu-cloud-decks.ts`) run the same maths. Each key is carried
  round at most 12 storms (largest circulation first), each deck on by its own row wind; the sub-cell pattern is read
  at the carried place. `readCloudDecks` reads the flow beside the field; `true-air.ts`'s `lastZonal` side channel
  and per-cell deck winds are gone.

## Fields added to widely built structs

- `stirred::CarryStorm` gains `rises_and_falls: bool` and `drift_lat_deg_d: f64`, both `serde(default)` and left out
  when false or zero, so a giant's table and its goldens are byte-identical.
- `want: "carry"` error for a world with no flow is now `no_flow` (was `not_a_giant`).

## Checks

- `folds.rs` tests: row drift alone; anticlockwise turning in the north keeps the distance from the centre; nothing
  moves beyond three radii (1e-12); area kept (spherical polygon); a sin² life acts for half its span; a backward
  spin turns storms and their tracks the other way; a storm moves smoothly between track points.
- `synoptic.rs` `carrying_round_storms_keeps_the_fields_spread`: mean within 0.08, spread within 8 %, over 500 cells
  moved. `a_faster_spin_makes_finer_weather` now sums 6 days (one day was too noisy once carried: 148 against 240).
- `tests.rs` `gm_orders_clear_skies_and_calm` checks day 1.5 (a 0.1-day storm has no cloud yet: 0.95 with, 0.54
  without).
- Renderer: `test/deck-folds.test.ts` (5 tests; red with the turn sign flipped), `true-air.test.ts` RC3 test.
- Browser: `tests/ui/deck-folds.e2e.mjs` (added to CI after settle-kit): a striped picture under a low at 60° N,
  drawn by the GPU node and by the processor. WebGL2 and WebGPU (headless Chromium): 2908 pixels compared, 0 wrong,
  935 moved. With the fold taken out: 638 wrong (red).

## Goldens moved, on purpose

- `tests/golden/weather.json`, `weather-storms.json`: the day's cloud now comes from carried noise, storms follow
  the spin and move between track points. This is the one weather reset the design asked for.
- `tests/golden/contract.jsonl` lines 282 and 283: the core lines that read Earth's weather. Core lane, queued by the
  coordinator.

## Cost (measured while the container was busy; noisy)

- Earth kernel map 480 × 240: 2.6 to 2.9 s against main's 1.87 s, about 40 % more. Per cell: turners 0.4 µs, the
  slices' acts 2.1 µs, places 0.83 µs per layer, noise 0.69 µs per read. Output byte-identical through the trims.
- Not yet cached: the acts are worked per cell though they depend only on the day. A cache in `rules::Prepared`
  waits for SR1 (PR 1024), which adds its own caches there.

## Seen (kernel maps, not True)

- Carried noise on Earth shows commas and spirals round lows. Without the fronts the long trailing cold-front band
  is missing; with them the dry-slot stamp is the most artificial shape. Fronts kept until RC5 compares on real
  pictures. Not seen on the PC's GPU.

## Not yet

- RC4: one roll for giants and rocky worlds through `settle-kit` (deletes the row slides in `gpu-face-roll.ts`,
  `flowFace`, the folds' own row shift and `giant-detail.ts`'s winding).
- RC5: compare and drop the stamped fronts, after real pictures.
- Acts cached per day (after SR1).
