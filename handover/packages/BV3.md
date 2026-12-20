# BV3: one builder for every world

Track BV (`status/body-view.md`). Thread "Build every world through one builder", 20 Dec 2026.

## What was there

Two builders made the surface crate's world record (`sse_surface::Body`):

- `sse_surface::bodies_of(run)` for a grown system, reading the formation run directly: makeup, water, when each
  world formed, its magma ocean's end, its mantle water, its largest merger, its settled spin, the system's
  inheritance, and a climate on its star's life line (`Climate::Star`);
- `adopt::bodies_from_facts` for everything else (catalogued, V3, hand-made), reading the stored facts.

A grown world's adoption wrote only its mass, radii and orbit, so everything else lived in the run alone, a hand
edit to it reached nothing, and BV2 had to patch four facts back over the run's answer (`facts_win`).

## What BV3 does

- **Formation hands over what it knows as facts** (`adopt::run_facts`): on each grown world
  `interior.core_mass_fraction`, `interior.water_mass_fraction`, `hydrosphere.water_mass`,
  `atmosphere.h2_envelope_fraction`, `early.formed`, `early.magma_ocean_end`, `interior.mantle_water`,
  `early.giant_impact_share`, `early.heavy_share`, and the settled `body.rotation_period` and `body.obliquity`; on
  each lone star `star.initial_mass` (paired stars already had it); on the system `star.c_o`,
  `system.k40_relative`, `system.r_process_relative`. All SI, all named in the fact table
  (`crates/sse-record/fact-table.json`; new: `early.formed`, `early.magma_ocean_end`, `early.heavy_share`,
  `interior.water_mass_fraction`, the last three already formation's hand-off kinds in `sse_formation::early`).
  `interior.mantle_water`'s unit was wrong in the table (a share): it is kg, as formation hands it over and the
  thermal history reads it.
- **One builder** (`adopt::bodies_from_facts`, on the body view): `worlds_at` builds every system through it; a
  grown system's run only dates it (its spec) and names its source "formation". `run_formation` (before anything
  is adopted) goes through it too (`adopt::run_bodies`: the facts adoption would write, kept in the run's order).
  The builder now reads:
  - the ground's radius as `body.solid_radius` where known, else `body.radius`;
  - bulk water from a typed makeup, else `interior.water_mass_fraction`; ice read off density only when neither;
  - the world's age from `early.formed`, its magma ocean's end from `early.magma_ocean_end`;
  - the system's inheritance (`star.c_o`, `system.k40_relative`, `system.r_process_relative`; the Sun's when
    absent, as before);
  - `early.heavy_share` where no makeup is typed (TC1's giant air);
  - orbit angles (pericentre, node, inclination) wherever the facts place the orbit in space;
  - spin source "formation" when the stored spin is still the one formation's adoption wrote (`facts_left_by`
    over the `sse.formation` publisher, the same reader as the catalogued facts);
  - the climate: a world carrying `early.formed` and no typed temperature follows its star's life line from that
    day (`Climate::Star`, life line from the star's `star.initial_mass`, every other star of the system lighting it
    at the wider of the two stars' orbits); any other world holds the temperature it has (`Climate::Fixed`).
- **Deleted**: the builder's two hand-written star anchors (one `anchor_of`), `sse_surface::bodies_of`, `sse_surface::envelopes_of`, BV2's `adopt::facts_win`, the
  `catalogued_facts` special (now `facts_left_by`), and the surface golden's "generated" part (its four systems'
  envelopes; grown envelopes are checked in the kernel, `one_builder_tests::generated_worlds_get_envelopes`).
- **The star rule** (`sse_core::body::is_star`): a row's own `body.kind` decides when it says one; temperature and
  V3 role only when it says none. A grown giant glowing with the heat of its formation carries a temperature and was
  taken for a star, so the one builder skipped it (found by `companion_worlds_tests`).

## Behaviour that changed on purpose

- A hand edit to anything formation handed over (core share, water, spin, formed date and the rest) now reaches the
  grown world's climate, ground and interior, as an edit to a catalogued world always did.
- A committed look-ahead's aged facts (`time.aged`: star mass, orbits) are read for a grown system like any other
  facts, rather than being shadowed by the run.
- A grown world's seasons are placed for its own settled tilt (before, for no tilt while its climate used the tilt).
- A grown world with a typed `planet.surface_temperature` holds it (before, the run's climate ignored it).
- Grown worlds without formation's own angles (Classic runs) take the angles the time suite drew for them
  (`spec_from_run`) rather than a second draw in the ice-age track; catalogued worlds' ice-age tracks use their
  real orbit angles rather than drawn ones.

## Goldens moved (core lane, granted by the coordinator 20 Dec)

- `tests/golden/contract.jsonl`, 23 of 380 lines: the adoption events carry the new facts (event ids, fact counts,
  state hashes, the export's head and every later state hash in those sequences); the two `run_formation` lines'
  surfaces move by unit round-off only (16 and 4,567 numbers, every one within 1e-9 relative; checked number by
  number).
- `tests/golden/areas/small-bodies.jsonl`, `world-stack.jsonl`: the adoption events again. One Kestrel world's
  stack (`u:kestrel/sys:40/body:0`) moves its temperature extremes by up to 0.18 K. Cause found and proven: where
  its perihelion falls in its seasons (`perihelion_ls_deg`, `orbits::perihelion_seasons`) is worked out from the
  facts, and reads the spin axis from `body.obliquity`, defaulting to no tilt. Before BV3 a grown world had no such
  fact, so its seasons were placed for an untilted axis while its climate used formation's tilt (166 degrees,
  spinning backwards): 132.0 degrees. With the settled tilt written as a fact, both read the same axis: 117.7
  degrees. Every other input to the world was compared field by field against main (same atlas date, age, orbit,
  makeup; radius and angles by round-off only), and with `body.obliquity` alone taken back out of the adoption the
  value returns to main's 132.0441139366045 exactly. A fix, not drift.
- `tests/golden/surface.json`: the "generated" part removed (above); every fixture unchanged.

## Checks

- `one_builder_tests::a_grown_world_is_built_from_its_facts` (absolute: core share, water, mantle water and merger
  share equal the run's exactly; age, magma end, formed date and the star's birth mass to 1e-9; settled spins say
  "formation"), seen RED with the hand-off facts taken out of `run_facts`.
- `one_builder_tests::generated_worlds_get_envelopes` (moved from the surface crate), also RED without them.
- `one_builder_tests::a_hand_edit_to_a_grown_worlds_makeup_reaches_it`: a typed core share is the built world's.
  Under the old second builder the core share came from the run (the BV2 fault for makeup); not re-run against the
  old code, which lacks the helpers the other two tests use.
- `sse_core::body` unit test: a planet with a temperature is not a star.
- The surface crate's two giant-heat tests now start from a fixture under a star's climate.
- `scripts/check.sh` (fmt, clippy -D warnings, every test, every ledger). Ledgers shrunk: Rust laws 1022 to 1021;
  old shapes, years: `sse-surface/src/lib.rs` 92 to 81, `adopt.rs` 102 to 101.
