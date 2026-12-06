# GU3: ground character and the landform table

Thread "Build ground character and landform table" (5 Dec 2026). Design `design/SSE4-ground-up-close-design.md`
sections 3.1 and 4.0, accepted by Alex 5 Dec 2026; his steer for landforms (5 Dec 22:27): "general systems that can
create interesting world features at the scale that makes sense", "efficient lookups and layered simplicity", "We
don't want [to] simulate more systems but make deterministic choices based on the broad (supplied?) height data and
broad geology."

## What landed
- `crates/sse-surface/src/ground.rs`: the ground character per tile sample, each number a closed sum from the
  tile's layers and the world's air, climate and impact history (no iteration, no new process): roughness at the
  floor and its Hurst exponent (creep fading, the crater fading's rule), loose layer (gardening, soil, dust, snow,
  angle of repose), rocks (breakdown, burial, talus, Golombek and Rapp's largest block), small craters
  (`CraterField::small_craters`: production, saturation, air cut, creep life), bedforms (W10's saltation, drag
  length), cracks, grain, the daily skin swing (W10's daytime balance; with no air the same balance without the air
  term), rills, and "soluble" as a lookup on the material and the world's liquid. Constants in
  `packs/base-surface/ground.json`.
- `crates/sse-surface/src/landforms.rs`: the landform table (`packs/base-surface/landforms.json`, 25 rows across
  volcanism, impacts, wind, liquid, sun, ice, dissolving, tectonics and mass wasting), a 14-shape profile library, and
  the keyed draw: one candidate a cell of the cube face per size class, chosen and kept by the place hash against the
  live rows' expected counts; classes placed largest first, smaller rows reading the slope larger features made and
  the rows they switch on (`then`); a row's height capped by a share of the relief this world's rock holds up at its
  gravity (`Layers::max_relief_m`). Only features below the fact floor are placed (GU3b stamps the rest).
- `crates/sse-surface/src/place_hash.rs`: the place hash shared with the GPU (agreed with GU2).
- Kernel op `read_ground_character` (`crates/sse-kernel/src/ground.rs`): tiles (packed like KR5), points (with the
  reasons as sentences), and a site's landforms. A new process `ground.wear` in `packs/base-time` declares it (TP4).
- Nothing moves a tile hash or a core golden line. Kernel wasm is unchanged in size class: the table and settings are
  built-in pack files fetched with the others (`crates/sse-builtin/files.txt`).
- No new side door: the ground settings and the landform table are read through the physics in force
  (`sse_physics::settings("ground")` and `("landforms")`, shipped copies in `scenario.rs` as the fallback), σ through
  the sheet in force, and the creep, climate and fact floor from the settings the world was surveyed under (`Survey`
  now keeps them, field `settings`). Reading σ from the sheet moved the skin swing in the 11th digit, so the area
  golden was blessed again after that change.

## Golden
New area `ground` (`tests/contract/areas/ground.json`, golden `tests/golden/areas/ground.jsonl`): on purpose, the
wider fixture set the design asks for. Moon and Mercury (airless), Mars (thin air), Earth (wet), Venus (thick air),
Titan (hydrocarbons), Europa (icy), Io (fresh lava), Enceladus (low gravity), the wet super-Earth (high gravity),
Triton (the thinnest air), Mars with a hand-pinned plateau and range (supplied heights), and Jupiter (refused: no
ground). Each pins points' numbers and a 1.5 km window's landforms.

## What reads oddly (honest state, all first cuts)
- Small craters at 10 m follow the kernel's creep fading, which wears a 10 m crater out in about a million years on
  the Moon, so the Moon reads under one crater of 10 m a km² where the maria are pocked with hundreds (fudge
  GU3-small-crater-life). Check the fading coefficient before GU5 reads the count.
- The fixture worlds' climates give Europa and Enceladus Earth-like sunlight, so their skin swings are large; that is
  the fixture's, not this read's.
- On a hand-pinned Earth plateau the cover still says water at +3000 m in the quick survey (pins do not redo the
  cover there); the golden uses a pinned Mars instead. Worth a look by the surface owner.
- Mars reads dust-mantled almost everywhere (the tile's own rule: no dust layer means fully mantled).
- Every count, size and threshold is a fudge row (GU3-*); every citation is unverified from memory
  (`docs/citations/ground-character.md`).
- The new `ground.wear` process changes the base-time pack, so the time crate golden's `manifest` hash was
  re-blessed (`tests/golden/time.json`, that one line only; the run digest is unchanged).
