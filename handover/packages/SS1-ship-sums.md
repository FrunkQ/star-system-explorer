# SS1: one set of ship sums, in the kernel's blocks

Thread "Move ship and station sums into the kernel", 6 Dec 2026. Architecture review row 15 (project files
`sse4/audits/duplicated-systems-2026-12-06-third-pass.md`), accepted by Alex 6 Dec 18:56 ("Yes to all"). Target: one set
of sums in the kernel's editable physics blocks that every screen reads; one delta-v law; a built ship kept through the
one logged door.

## What was wrong (read in the code, main e1517770)

- **Two delta-v laws.** The screens' `driveFacts` used the relativistic rocket; the kernel's `Ship::dv_m_s`, staging
  and every flight used Tsiolkovsky. The antimatter probe read 193,606 km/s on its card and 230,259 km/s in flight.
- **The sums lived in the screen.** Tank room, crew and cargo room, waste heat and radiators (`needsOf`), the drive
  (`driveFacts`), a build's masses, walls, trusses and loads (`buildTotals`, `ship-walls.ts`), the build's ship record
  (`buildRecord`), the broker's legs (`legsPropellant`, `jobRoom`), a radiator fallback (`radiatorArea`): all in
  TypeScript, beside kernel blocks (`sse.ship.*`) that held the same laws unused.
- **Wrong physics in one place.** Engines firing together blended their exhaust by thrust; the right blend is by mass
  flow (total thrust over total flow). The designer's burn time used the exhaust's rest-mass flow, too long by gamma for
  a fast drive.
- **A kept build never flew.** "Keep with the ship" saved `construct.design`, but flights read `construct.nav_ship`; the
  Workshop builder had no Keep at all.

## What it does now

- **Blocks** (`packs/base-physics/formulas/ship.json`, written by the package's generator, cited): `sse.ship.stage_dv`
  v2 (relativistic, Ackeret 1946), `sse.ship.mass_ratio` (its inverse, and the burned share), `sse.ship.speeds_added`
  (Einstein's velocity addition, for stages and phases), `sse.ship.jet_power` v2, `sse.ship.propellant_flow` (the
  ship's rest mass falls at F / v_e), `sse.ship.exhaust_particle` (energy per atomic mass unit, and its photon),
  `sse.ship.load_mass`, `sse.ship.shield_mass`, `sse.ship.thrust_to_weight`; `sse.flight.burn_time` v2 is relativistic.
- **One law in the kernel.** `crates/sse-nav/src/sums.rs` runs each block by id (no maths of its own); `Ship::dv_m_s`,
  `propellant_for`, staging and phase sums (`budgets.rs`), power readings and flight figures all go through it.
- **One op, `ship_sums`** (`crates/sse-kernel/src/ship_sums.rs`, read only, trivial cost): give a ship record or id, or
  a build recipe (`sse.build/1`) and its "Parts from" year. It answers the ship record, its needs (drive, tanks,
  crew and cargo room, waste heat, radiators, shield), each figure's block id, a build's totals (masses with where each
  came from, walls by the thin-wall block, kind rows, the truss rule, tank loads, thrust and blended exhaust, what it
  could not count), and with `legs` the propellant for a job worked backwards, its tank room and each engine's
  thrust-to-weight. The palette and design rules come from the loaded packs (`ShipParts::from_stack`, kernel field
  `ship_parts`, rebuilt on `load_stack`; base-parts and base-ships are the built-in floor), densities and alloys from the
  data sheet.
- **Screens read it.** Builder, its shopping list and card, broker, designer, plans, the ship-at-world view, the landed
  ship and the Power card. Deleted from the screens: `driveFacts`, `tanksOf`, `needsOf`'s sums, `readPropellants`,
  `buildTotals`' sums, `buildRecord`, `fuelDensity`, `ship-walls.ts` (whole file), `legsPropellant`, `jobRoom`,
  `enginesFor`, `radiatorArea`. What is left in TypeScript is drawing (placing, the hull's shape, the stand-in size of
  an unsized tank, which never reaches a figure) and words.
- **Keep.** A construct with a build kept on its Edit desk now flies as that build: Ships and stations reads its ship
  record from `ship_sums` of the build. The Workshop builder has "Keep as a design" (made-things store kind `ships`,
  saved with the campaign); kept designs open from the same list as the catalogue.

## Numbers that change

Flight numbers (kernel, now relativistic) for the stock and pack ships:

| Ship | Delta-v before | After |
|---|---|---|
| Antimatter probe (base-nav `relativistic-probe`) | 230,258.5 km/s | 193,605.9 km/s (-15.9%) |
| Longshot (paper spacecraft) | 10,989.2 km/s | 10,984.3 km/s |
| Rescue cutter | | -1.6e-5 relative |
| Fusion torch | | -7.1e-6 relative |
| The other 34 records | | under 3.5e-7 relative |

- The screens already showed the relativistic figure, so cards do not move; flights and staging now agree with them.
- A build with engines of different exhaust speeds now blends them by mass flow (2 and 4 km/s at equal thrust: 2.67
  km/s, was 3). One-engine builds and the example ships do not change beyond the last digits.
- A designed ship's burn time at relativistic exhaust is shorter by gamma (the probe's); chemical drives unchanged.
- A plan's tank budget no longer counts the stand-in room drawn for a fuel the sheet cannot size.
- An unshielded build's needs weigh no shield (its record still carries the planner's default areal density).

## Goldens

- **Core** `tests/golden/contract.jsonl`: 8 lines, last digits only (routes' burn durations and propellant, the
  ship-at-world and voyage figures, ship power's jet power at a few km/s, the 600 km/s torch's burn by 0.45 s), all
  from the relativistic rocket law and jet power through their blocks, and the formula manifest hashes.
- **Areas**: `compound-budgets` (staging, last digits), `flying` (last digits), new `ship-sums` (the op).
- **Reach**: seven new block files under `tests/golden/reach/G/`.
- **Nav** `tests/golden/nav.json`: the torch routes' delta-v by under 1e-5 (1,247,664.9 to 1,247,656.0 m/s at 100%) and
  their days in the fourth decimal, from the relativistic burn; the three plan hashes follow.

## Checks

- `crates/sse-kernel/src/ship_sums_tests.rs` (7): a stock ship by its blocks; near light every path is relativistic
  (op, staging, two stages under c); a build from its parts (the wall from the block); every example ship sums; the
  mass-flow blend is exactly 8/3 km/s; legs propellant; an ask with neither ship nor build is an error. Seen red with
  `stage_dv` put back to Tsiolkovsky (two fail).
- Renderer tests now ask a real kernel (`packages/renderer/test/ship-kernel.ts`): `ship`, `ship-design`, `ship-build`,
  `ship-masses` (was `ship-walls`: the 501 kg wall, cited masses, kind rows, the 1990 and 2026 truss, absolute),
  `ship-broker`, `ship-mesh`, `ship-abilities`, `ship-build-ports`, `compound-layout`, `rockets` (Saturn V), `assembly`
  (ISS), `builder-shapes`, `tests/ui/traveller-ships`; `flow.test.ts` checks the kernel's radiator area by hand.

- The builder pairs every figure's words with the recipe the kernel answered (`buildLayout(..., asked)`), so a fresh
  edit never shows the new g/cm2 beside the old answer's tonnes; `ship-builder.e2e` waits for the kernel's answer.

## Left

- **Stations** (SS2): station sums (`station-design.ts`) are still the screen's; next package, same op family.
- **Settings door**: `ShipParts::from_stack` is the shape agreed with "Build one settings door for packs"; it moves onto
  the door when that lands.
- **Op table**: done. `ship_sums` is declared with `#[op(trivial, reads, answers = "ship_sums_are")]` on its `Request`
  variant; its handler is `Kernel::ship_sums` in `ship_sums.rs`, and `parts_in` runs in `load_stack` (`ops/door.rs`).
