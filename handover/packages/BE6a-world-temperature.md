# BE6a: a world's temperature is one block, run everywhere (8 Dec 2026)

Ask: Alex, 8 Dec 2026 01:00 UTC, "Yes to all recs" to the block editing design's ten questions
(`handover/design/SSE4-block-editing-design.md` section 13). Question 8: convert the ten headline physics relations
into editable blocks as owned packages, starting with a world's temperature, in place of "as touched". This is BE6
in section 12; this package is its first part. Read: `sse4/audits/block-editing-reads/hard-coded-physics.md`
section 6 (project files). Built on BE3 (PR 1088), which loads the block library from the stack and lets a pack give a
block a new working.

## What changed

- **One writing of how warm a bare world is.** The block `sse.climate.equilibrium_temperature`
  (T = (f S (1 − A) / σ)^¼) is now what compiled code asks for a world's warmth. The audit counted seven Rust writings;
  there were ten, every one replaced:
  - `sse-surface/src/lib.rs`: a generated world's warmth by date (`278.6 · flux^¼ · (1 − A)^¼`), and a catalogued
    world's measured temperature carried through its star's life (`(L / L_now)^¼`, now the block's answer then over
    now, so a non-linear working such as a table moves it correctly).
  - `sse-kernel/src/adopt.rs` (two): a catalogued world's equilibrium temperature (`T★ √(R / 2a) (1 − A)^¼`), now
    the star's light from `sse.star.luminosity`, through the light door, into the block.
  - `sse-climate/src/conditions.rs`: the climate's effective temperature (what the weather, giants and decks read).
  - `sse-weather/src/colourants.rs`: a giant's equilibrium temperature.
  - `sse-small/src/member.rs` (two): a small body's temperature and its perihelion temperature (`278.6 L^¼ / √d`).
  - `sse-codes/src/plan.rs`: where a coded world of a given warmth sits (an inverted `278.6`), and
    `sse-kernel/src/ops/systems.rs`: where an example world sits (`L = 16πσa²T⁴` inverted). Both now ask the block
    backwards by halving (`sse_physics::warmth::distance_for_k`), so there is no second, inverted writing.
- **A world's own heat stands on that block.** `sse.light.effective_temperature` was a second writing of the same
  balance with its own hard `/4`. Its contract is now (bare temperature, own heat): T⁴ = T_eq⁴ + q / σ (version 2.0.0).
  The base light pack's emission flow wires the bare-world block into it. So an edit to the bare-world block reaches
  the giants' glow, the giant lab, the climate's effective temperature and the emission flow as well.
- **No starlight is no warmth.** The bare-world block refused a flux of zero ("positive"); it now takes zero or more
  and gives 0 K, as the glow block always did. A ship in deep space no longer fails its emission flow.
- **`sse_physics::warmth`**: `bare_k`, `glow_k`, `glow_over_k` (the two blocks in force), `law_in_force` and
  `starlight_w_m2` (the light door with the spreading block in force; `sse-surface`'s `law_in_force` now asks this),
  `bare_at_k`, `distance_for_k`, and the general `rising_to` / `falling_to` for asking any block chain backwards.
- `ops/systems.rs`'s sample sun reads the sheet in force instead of compiled constants (the side-door audit missed its
  `use sse_core::{math as m, sheet as sh}` form; the change showed it). Same values, no golden move.

## Tests

- `crates/sse-kernel/src/warmth_tests.rs`, the stack-edit test the design asked for (section 5.3), through the real
  change-set path: a GM's box (the shipped block × 1.05, with a model number and an equation) fills the block in a
  `try_changes` set, every departure the kernel lists is confirmed, and the built campaign pack is loaded.
  - Sol: every world without a measured temperature moves by exactly the factor (the Moon 270.34 K to 283.85 K,
    absolute); measured worlds (Mercury, Venus, Earth, Mars, the giants, Titan, Triton) keep what was measured.
    Loading the stack again without the pack, on the same kernel, returns the whole resolved system bit for bit.
  - A grown system (formation adopted): every world warmer, by the whole factor where only starlight warms it, and
    withdrawn bit for bit.
  - Seen red: with adopt's old writing put back, the Moon stays at 270.34 K; with the surface's old `278.6` put back,
    the grown system's inner world does not warm.
- `sse-atoms`'s Rust copies (`test/climate.rs`, `test/light.rs`) follow the blocks' new faces;
  `moved_blocks_keep_their_faces_and_bits` holds.

## Golden

Core lane: `tests/golden/contract.jsonl` moves (7 lines). The typed `278.6` was the Sun's 1 au bare-ball temperature
rounded; the sheet's own L_sun, au and σ give 278.3 K, so generated and estimated temperatures move by about 0.1 %
(for example a world at 419.84 K is now 419.46 K) and what depends on them follows (lids, heat flow). The formula
change moves the stack and manifest hashes. Areas: `giants`, `small-bodies`, `world-stack`; `tests/golden/surface.json`
(two generated digests; no regime changes). `block-contracts.txt` (the glow block's contract).

## Ledgers

Side doors: `sse-climate/src/conditions.rs` 3 to 2. Light sites: `sse-surface/src/lib.rs` 2 to 0 (the law's exception
moved with it to `sse-physics/src/warmth.rs`). Block copies unchanged at 94 pairs.

## Not in this package

- What the surface's energy balance engine and the ground's noon cap do with absorbed light (`ebm.rs`, `ground.rs`)
  is method inside a fixed engine (design 5.5), not a world's temperature.
- The flat 30 K greenhouse (`greenhouse_k`) is the next headline relation (BE6b).
