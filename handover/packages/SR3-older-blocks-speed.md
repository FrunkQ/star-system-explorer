# SR3: asking a block by name is cheap, and two long waits are gone

Thread "Check older physics blocks for optimising". Alex, 27 Dec 2026, 22:55 UTC: "we need to see if some older physics
blocks have been similaly optimised". The review and its measurements are in project files
(`sse4/audits/older-blocks-speed-2026-12-28.md`); 622 of the 679 formula blocks needed nothing.

## What changed

1. **The cosmic web's table is worked out once.** `Fill` tabulates the halo mass function from fixed settings, yet every
   cell of a web view built it again. `Fill::kept` keeps it.
2. **An open Cutaway rests.** Its effect listened to the answer it wrote, so every answer brought the same question again,
   for as long as the view was open (since PR 1351). It now looks at the old answer without listening.
3. **The trade winds' share is worked out once per circulation.** `Circulation::easterly_share` rests on the cells' edges
   alone, but was summed again for every place under the trade winds: the most-run block sum of all.
4. **Asking by name is cheap for every caller.** `sse_physics::run`, `block`, `law` and the constant reads find a block in
   one or two looks (`sse-physics/src/quick.rs`), read a constant from its row once, and make no list but the answer.
   `run_many` clears only the columns a short formula uses.

New for builders: `sse_physics::memo_for(key, &given, make)` keeps a value once for each thing it is given, for the
physics in force. Use it where a loop would work out the same table or sum at every place. Everything kept dies with its
physics, so an edit is never answered from before it.

## Measured

A tour of the app recorded in a browser (1,435 kernel requests, the Cutaway's repeats left out), replayed in Node on the
wasm kernel, main a24166939 with PR 1412 against the same with this. Two runs each, side by side, on a cloud machine
that wobbles by 5 to 10 per cent.

| Requests | Before | After |
|---|---|---|
| The whole tour | 236 to 239 s | 185 to 188 s |
| Cosmic web, 4 views | 69.5 s | 26.7 to 27.5 s |
| Weather, 236 reads | 25.2 to 25.6 s | 19.0 s |
| Living cover, 27 reads | 5.1 to 5.2 s | 4.4 to 4.5 s |
| Cutaway of Mars, left open | 761 asks in about 90 s | one ask for each change |

The sky, whole-system and galaxy reads show no change beyond the wobble.

## Proof

- No recorded answer moves: no golden changed, and none was blessed.
- Every answer on that tour, and to all 884 contract requests, is the same byte for byte in the wasm kernel.
- `quick_tests.rs`: every block in force is found and is the same block; near-miss names find nothing; an edited sheet
  gives its own constant; a kept answer is made once, and again under new physics.
- `cutaway.e2e.mjs` counts the asks of an open Cutaway. It fails on the old view (6 asks, then 16 three seconds later).

## Tried and left

- Weather colours as one run down the wavelengths: no gain beyond item 4.
- Holding the 57 often-named laws one by one: after item 4 the biggest is under 1 per cent of a tour of the app. Do it
  when a file is open for other work.

## Left for later, in order (each moves recorded answers unless it says not)

Each needs a turn in the core golden lane.

1. `sse.climate.infrared_optical_depth`: 0.836 at 1 bar whatever the air is made of. Matters most for worlds unlike Earth.
2. `sse.weather.lifted_temperature`: the heat capacity of a two-atom gas (7/2) is in the formula, so carbon dioxide air
   is off. It should be an input worked out from the air.
3. `sse.surface.moisture_reach` (8.9 days, 59 per cent given back), `sse.surface.air_mass_reach` (2.5 days) and
   `sse.surface.orographic_rainout` (1,500 m): Earth's values for every world. With the surface thread.
4. `sse.composition.crust_fraction`: a crust 20 km thick at 2,700 kg/m3 for every world.
5. `sse.ocean.brine_freezing_point`: water and table salt only.
6. One law twice: `sse.atmosphere.scale_height` and `sse.air.scale_height` (by molar weight, by molecule mass). Last digits.
7. One law twice: `sse.ship.mass_ratio` and `sse.flight.burn_time` share one series. Last digits.
8. The sky's old stars and remains (`sse_cosmos::remains`, `Piece::density_over`): about 55 s of a 323 s profiled tour,
   the largest single cost left. Not a block. A faster sum would probably move last digits; no fix was tried.
9. `Val::from_serde` for the records between climate and weather stages (`stages.rs` in each) to `Val::held`, once PR 1411
   brings it: smaller kernel, no answer should move. Size not measured.

`sse.light.auroral_radio_power` and `sse.light.cyclotron_frequency` have no caller a text search finds, apart from tests.
