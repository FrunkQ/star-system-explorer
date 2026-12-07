# SS2: one set of station sums, in the kernel's blocks

Thread "Move ship and station sums into the kernel", 7 Dec 2026. Architecture review row 15, second half (SS1, the ship
sums, merged as PR 1030). Accepted by Alex 6 Dec 18:56 ("Yes to all").

## What was wrong (read in the code, main 8e3a81ac)

- **The station sums lived in the screen.** `packages/renderer/src/station-design.ts` worked out a station's room, the
  smallest spun radius a person can bear, its turns a minute, the hull's hoop strength and a tower's (`hoopNeed`,
  `strengthVerdict`), solar panel and radiator areas (radiator with a hard-coded emissivity 0.9 and two faces), its mass,
  escape speed and whether its own gravity makes it a body, and its berths, all in TypeScript. No kernel block held the
  spin, strength or solar laws.
- **The tech ladder was read twice.** The screen loaded base-tech's `spin_rpm` and `strength_for_weight` itself.

## What it does now

- **Blocks** (`packs/base-physics/formulas/station.json`, family `sse.station`, cited): `spin_radius` (R = g / (2 pi
  n)^2, Halliday), `spin_rate` (its inverse), `hoop_strength` (strength-for-weight a spun ring's hull needs, g R (1 + L) k,
  Roark), `tower_strength` (g H k / f, Gordon), `solar_area` (P / (e F), SMAD). Spin is in Hz, the unit the reader knows.
  Room, radiators, loaded mass and escape speed reuse the ship and planet blocks (`sse.ship.crew_volume`,
  `radiator_area`, `load_mass`, `sse.planet.escape_velocity`).
- **One op, `station_sums`** (`crates/sse-nav/src/station.rs` runs the blocks; handler `Kernel::station_sums` in
  `crates/sse-kernel/src/ship_sums.rs`; read only, trivial cost). Ask with population (living style, gravity, power,
  mass, port, berths, sunlight optional): it answers volume, the smallest spun radius and the spin limit, power, solar
  and radiator areas, mass, own-gravity verdict, berths and dock classes, and each figure's block id. Ask again with the
  `frame` the shape drew (spun radius or tower height, reach, size): it adds turns a minute, the hull's strength verdict
  against the tech ladder (ordinary rung, the rung that carries it, or none: fictional) and escape speed.
- **Rules from the loaded packs.** `ShipParts` gains `station` (base-ships `station_design`) and `limits` (base-tech
  figures). base-tech joins the built-in floor (`crates/sse-builtin/files.txt`, `parts_in`).
- **Screens read it.** `buildStation` asks twice (needs, then the drawn frame) and lays out the shape; the plans screen
  (`StationPlans.svelte`) shows "Working out the station's sums" until the answer lands, latest design wins. Deleted
  from TypeScript: `hoopNeed`, `strengthVerdict`, `StationLimits`, `StrengthMark`, the room, spin, solar, radiator,
  mass, escape-speed and berth sums. What is left is the shape's arrangement and the words.

## Numbers that change

- None intended. The formulas are the screen's, moved into blocks. The radiator now reads the ship design's radiator
  rule (emissivity 0.9, two faces: the same values the screen hard-coded). Sunlight still defaults to the Sun's at 1 AU
  (`S_sun` from the data sheet).

## Goldens

- **Core** `tests/golden/contract.jsonl`: unchanged.
- **Areas**: `ship-sums` gains four `station_sums` cases (a 10,000 home; the same as a port with an 830 m spun frame; a
  2-million tower 30 km tall; a negative population refused).
- **Reach**: five new block files under `tests/golden/reach/G/`. base-physics manifest re-blessed for the new file.

## Checks

- `crates/sse-kernel/src/ship_sums_tests.rs` (3 new): the Stanford torus (10,000 people, 830 m) turns about once a
  minute from its blocks; a ring too big for steel and a tower too tall are megastructures; a heavy enough station holds
  a walker. Seen red with the turns-a-minute conversion broken (the torus test fails).
- `packages/renderer/test/station-design.test.ts` now asks a real kernel: every shape builds, sizes scale, the spin
  limit, the megastructure line from the kernel's strength verdict, towers, own gravity, the same recipe the same
  station.

## Left

- **Settings door**: `ShipParts.station` and `ShipParts.limits` move onto the door with the rest of `ShipParts`.
- Sunlight at a station's real distance from its star: the screens don't pass `flux_w_m2` yet (the op takes it).
