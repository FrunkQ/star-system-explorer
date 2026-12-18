# RB3b: headline relations that had two competing laws

Track: physics debt (`status/physics-debt.md`), package RB3 (BE6b to BE6g of `status/headline-blocks.md`).
Alex picked one law for each pair on 17 Dec 2026 22:40 UTC ("Yes to all four picks"); envelope loss and the
climate's scale height needed no choice. One batched PR, one core-golden slot.

## What moved

| Relation | Was | Now |
|---|---|---|
| Tides (BE6f) | Surface: moment factor 0.33, k2 0.3 / Q 100 for every world, orbit rate from the host alone; block `sse.tides.locking_time` with its own 0.4 and k2/Q 0.015 settings | `sse.tides.locking_time` 2.0.0 and `sse.tides.eccentricity_heating` 2.0.0 take the world's own moment factor and k2/Q as inputs, and the moon's mass in the orbit rate. Moment factor from `sse.interior.inertia_two_layer` (rocky, from the iron core's size) or `sse.interior.inertia_giant` (giants); k2/Q from `sse.tides.andrade_response` with the rock in force, or the giant setting (Lainey 2009). One writing for the surface (`sse_surface::moment_factor`, `k2_over_q`, `own_tide`), the kernel's tides and `orbits.rs` locking. The Rust copies of the inertia blocks are gone |
| Greenhouse (BE6b) | A flat `greenhouse_k` 30 K added to every world with air | The grey law from the air's infrared optical depth: new block `sse.climate.infrared_optical_depth` (τ = k (p/p0)^n, Pierrehumbert 2010) feeding `sse.climate.grey_surface_temperature` through `sse_physics::warmth::under_air_k`. Place models and world codes use the same door (`grey_factor`, `optical_depth`) |
| Star brightness (BE6d) | Three laws: Hurley and Tout fits (formation), Eker mass-luminosity (`luminosity_solar`), the cosmos's own power law | Hurley, Pols and Tout 2000 with Tout et al. 1996 everywhere. `sse.star.ms_luminosity` and `sse.star.ms_radius` 2.0.0 take mass, metallicity and age; the fits moved to `sse-atoms/src/hurley` (formation re-exports them) and are marked as those code blocks. `sse.star.ms_lifetime` (formula) retired: the lifetime is an output of `ms_luminosity`. The cosmos takes L and R from Hurley at the same share of life; above 100 M☉ it scales on |
| Planet radius (BE6e) | Zeng 2016 in formation with water ignored; an inverted copy in world codes | One block `sse.interior.rocky_radius` 2.0.0 with the world's own water share (Zeng et al. 2019's ×(1 + c3 w), c3 = 0.5), run forwards and backwards through `sse_physics::sizes` |
| Envelope loss (BE6g) | Energy-limited loss with a typed efficiency in `sse-formation/src/early.rs` | Block `sse.atmosphere.envelope_loss` (Owen and Wu 2017) |
| Climate scale height (BE6c) | R T / (M g) in `sse-climate/src/conditions.rs` | `sse.air.scale_height` held once per physics |

## Ledgers

Rust laws 1,039 to 1,022; block copies 82 pairs; side doors shrunk (kernel adopt.rs 6 to 4 sheet reads). The
Hurley fits keep their ledger slots as `// code block: sse.star.ms_luminosity` / `ms_radius` (the file moved
crates, which the per-file check reads as new); the core-size stepping, moved out of `core_history` so the moment
factor shares it, is marked plumbing.

## What it changes that a GM would see

- Generated worlds with no air (formation's young worlds) lose the old flat 30 K; worlds with air warm by their
  own optical depth (Earth's 1 bar gives τ 0.84 and about 33 K; Venus's 92 bar gives about 500 K).
- Moons and planets lock and heat by their own make-up (core size, rock, giant or not), not one shared k2/Q.
- Low-mass stars in the cosmos are hotter at the bottom of the range (0.08 M☉ about 2,930 K, was 2,285 K).

## Goldens

Moved on purpose, blessed once on main a9176f4b (epoch file `crates/sse-core/epochs/2026-12-18-four-picked-laws.md`):

- Core `tests/golden/contract.jsonl` and most area goldens (`tests/golden/areas/*.jsonl`): stack hashes (the
  physics and reference packs changed) and the worlds' warmth, spins and sizes where a case reads them.
- Formation (`formation*.json`), surface (`surface*.json`), stars and place, time (`time*.json`), weather
  (`weather*.json`): the new greenhouse, tides, brightness and radius.
- Reach: `G/sse.star.ms_lifetime` and `G/sse.star.ms_luminosity_at_age` gone with their blocks; new
  `G/sse.atmosphere.envelope_loss` and `G/sse.climate.infrared_optical_depth`.
- The frozen contract physics `tests/fixtures/packs/base-physics.json` takes only the two changed flows
  (moon tides, star main sequence) and the k2/Q kind.

Tests changed with the physics: the Sun's life rung is Hurley's 11.0 Gyr (was 10 Gyr exactly; the rung now runs
`sse.star.ms_luminosity` from new sheet rows `Z_sun` 0.0142 and `age_sun`, Asplund 2009 and Bouvier and Wadhwa
2010); the V3 methane sea world sits at 9 AU (13 AU froze it once the flat 30 K went); Iapetus turns by its
measured model, not the tides' lock (its own cold interior gives k2/Q about 1.5e-6 and a 700 Gyr lock from
break-up spin: the known Iapetus puzzle, Castillo-Rogez et al. 2007). The main-sequence lifetime now scales by
homology with changed constants (M / L), as the retired formula did.

## Speed

The first push failed the PC GPU check: a base-set postcard took 111 s to draw (main 63 to 74 s, limit 90 s),
because the cosmos worked out Hurley's fits and main sequence for every star it drew (a remnant too), and a star
of its own metal share built a fresh fit set each time. Now the cosmos reads each composition's main sequence from
a table worked once (`sse-cosmos/src/stars.rs` `MsTable`, log L and log R on 64 masses by 32 shares of life,
read bilinearly) at the nearest 0.1 dex of [Fe/H] (a soft edge for speed; Alex 1 Dec, "accepting soft edges"),
only for the phases that read it. The block itself keeps its fits per composition (`hurley::fits_for`). The
postcard now draws in 73 to 79 s here, native contract requests within a few percent of main.

## Left

- `orbits.rs` and the surface still start a world's spin by different rules (break-up spin against the pack's
  10 h); one rule should win.
- `sse-place/src/model.rs` keeps its own Lopez and Fortney envelope radius.
- Mutual Hill spacing and the disc's aspect ratio need blocks of their own (RB3a's list).
