# RB6w: the weather engine's laws are blocks

From Alex's "yes to all - get the core engine fixed" (26 Dec 2026) and his word on speed the same evening. The weather
crate (`crates/sse-weather`) held 106 laws in Rust that nobody could see or edit. It now holds none unmarked.

## Done

- **35 formula blocks** (`sse.weather.*`) for laws worked once for a world, a band, a storm or a source: deformation
  radius, the growing wave, storm rates, eddies' lives and strain, adiabats and deck heights, polygon waves, colourants,
  visibility, thunder and lightning, eruption and fire plumes, impact winters, veils and smog. The engine runs them, and
  an edit reaches the weather (`rb6w_tests.rs`).
- **Six code blocks** (`src/stages.rs`) for the laws worked at every cell or step, which stay Rust for speed (Alex,
  17 Dec 2026): `storms`, `sky`, `giant_wind`, `giant_carry`, `giant_mixing`, and `read_sky`, which turns a sky into plain
  numbers. They take the climate's own world record, so a flow given a world can run them beside the climate's stages.
  `stages_tests.rs` holds each to the kernel's answer and wires three of them in a flow.
- **One shared set of map sums**: `sse_core::sphere`, `Draws::poisson` and `Draws::direction` (written by the surface
  thread) replace the crate's own copies.
- **What starts the engine**: weather's row in `sse_physics::starts::ENGINES`.
- **What stays Rust as plumbing**: 38 marks (geometry, draws, noise, searches, solvers' steps, tracks along a wind), each
  file's count and reason in `rust-laws.txt`. The ledger goes from 866 laws to 760.

## Goldens

No answer moves. A probe hashed 27 results (tiles, patches, reports, climate, flow, carry, mixing, veils) over 17 worlds
before and after: all the same bits. New files only: a reach golden for each new block.

## What to know

- Same bits needs the Rust's order of operations: `strength * x * x` is not `strength * (x * x)`, and `x / DEG` is not
  `to_radians`.
- A law asked in a loop is held once (`EddyLaws`, `Lift`, `VeilCurve`), and a value the same for every cell of a call sits
  in `Prepared`.
- The veil's peak is searched once a curve, no longer once a read.

## Found, not changed

- `sse-kernel/src/giant_colour.rs` works out the height of a pressure level itself; it could run
  `sse.weather.pressure_level_height`.
- `aerosols::veil_cooling_k` is called only by tests, so an eruption's veil cools nothing in the app.
- Weather is also worked out for a pressed place, the ground view and sound, which have no start point of their own; the
  row names `picture.drawn`, the one that fits.

## After the merge: one law for the top of the air

`sse.weather.tropopause_temperature` is gone; every world runs `sse.weather.skin_temperature` on the heat it sends out. The two
can differ in the last digits, but no contract golden moves.

## Speed

In the browser kernel (wasm, optimised) in Node, before and after in turn, five days each, middle time in ms. All 100 pairs
of answers are the same bytes. A tile is 48 by 48 cells.

| Read | Before | After |
|---|---|---|
| Fast-spinning Earth, two tiles (the windiest) | 1,797 | 1,812 |
| Earth | 355 | 393 |
| Mars | 248 | 227 |
| Locked temperate world | 177 | 174 |
| Titan | 173 | 169 |
| Venus | 718 | 140 |
| Earth with smoke and ash | 439 | 429 |
| Jupiter tile, patch | 72, 41 | 72, 40 |
| Jupiter carry, flow, mixing | 67, 40, 16 | 69, 40, 17 |
| Jupiter's cloud carried back | 4,243 | 3,929 |

The machine was busy, so differences under about a tenth are noise. Venus is quicker because its cloud deck is worked out
once a call, not once a cell.

Measured again on 27 Dec with formation's faster formula runner in both (main 8993f697 against main with this): the same
reads take 9,723 ms before and 8,806 ms after, all 160 pairs of answers are the same bytes, and no read is slower beyond the
noise. The kernel is 22.90 MiB, was 22.84 MiB.
