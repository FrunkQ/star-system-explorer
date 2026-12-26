# R2 and R3: rocks, landforms, caves, craters and vents on the one collapse engine

Thread "Run the collapse engine top to bottom", 26 Dec 2026. Alex: "when do we get the collapse engine running top to
bottom?", then "yup - its all coming together" to doing addresses and the ground's features first.

## What it does now

- **One id scheme.** A generated feature is `<kind>@<key>`, the key the whole numbers its own draw is made from
  (`crater@12`, `crater@3.0.41.7.0`, `cinder-cone@4.9.88.120`, `lava-tube@1.20.31.0`, `ocean@4.9`, `vent@2.5.7`), never a
  count of what else was found. So a feature is found again from its address alone. The older spellings are gone.
- **Five level rows** in `packs/base-surface/levels.json`: `crater`, `landform`, `cave`, `rock`, `vent`. A row names the
  kinds it owns (`kinds`), or a table whose rows are its kinds (`kinds_from`: `landforms`, `passages`, `regimes`), and two
  rows may not claim one kind.
- **One finder a level** (`crates/sse-kernel/src/features.rs`): the plug-in a row counts with, given an id, finds that one
  feature on the surveyed world and answers a `Thing`. `keep_thing` is the one path; the vents' own path is gone.
- **`keep_scan`**: what a region scan finds that stands out and is not already charted, the biggest 64, in one event.
  Scanning again writes only what is new. The map on the ground calls it for a game master's seat after its scan.
- **`rename` keeps** what it names. A name on something the world does not draw is still only a name.
- **Read back**: `ui-contract` `poisFromRecord` reads hand-made places and kept features from the system read in one go; a
  kept point stands over the drawn one with its id, on the map on the ground and the planet map.
- **A kept landform is drawn from its record** (`features::overlay`), so an edited height, size, facing or place shows,
  and one a later rule no longer makes is still there. It lies over the kept `ground.site` answer, outside the stage, so
  keeping never throws away worked-out ground.
- **The renderer draws from the kernel's seed** (`place_seed` on the ground read), so the rock on the screen is the rock
  the kernel keeps. `sse-surface/src/rocks.rs` is the renderer's draw in Rust; the same vectors are pinned on both sides.

## Faults found and fixed on the way

- A landform's look at its larger neighbours stopped at the edge of the window, so two windows sharing ground could
  place different small landforms on it.
- The last two landform size classes could share a cell level, so one key named two features.
- Vents took a last vent past the heat there was to feed it (3.7% over on an Io-like world once the seed moved); a vent is
  now taken only while the heat left can feed it.
- Vents, dips and row caves hashed the world's address without the universe's seed: two campaigns had the same ones.

## What moved in the goldens

Ids, addresses, made-up names, causes that quote an id, vents and row caves. **No tile height moved.** Core: two lines (a
survey and a cave survey). Epoch `crates/sse-core/epochs/2026-12-26-features-named-by-their-own-place.md`.

## Tests, each seen red with its fix taken out

`crates/sse-kernel/src/features_tests.rs` (a scan against each key alone on a fresh kernel, windows, the record drawn, rocks
and craters by key, one level a kind, a name keeps), `rocks_tests.rs`, `landforms` tests, `thing_tests.rs`, the `engine`
contract area, `points-of-interest.test.ts`, `tests/ui/surface-map.e2e.mjs`.

## Owed

- Rivers, seas and ranges have ids but no level row: they are not kept yet.
- A landform the kernel carries in its heights (about 300 m and up) keeps its record when a rule version moves, but the
  tile's own heights then follow the new rule.
- An edited crater or cave is on record but the ground is not cut again from it.
- Craters, landforms, caves and rocks have no stock yet (each row says why); belts handing worlds their impactors is R4.
