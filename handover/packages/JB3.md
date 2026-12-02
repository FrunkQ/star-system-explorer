# JB3: the stir horizon, real ages and the mixed face

Design: `handover/design/SSE4-jet-barriers-design.md` sections 5.2 to 5.4 (corrected to the build in this package). Status rows: `handover/status/true-air.md`. Alex's call (1 Dec 19:25, decision card "Yes, plus long exposure"): build JB3 to JB5 as the design recommends; a device that misses the bar shows the mixed face. Then (via the coordinator): "Try them against each other", the quick trace (JB4, thread "Speed up the traced giant clouds") against shader folds (JB6, design section 12).

## What is built

- **Blocks** (`packs/base-physics/formulas/weather.json`):
  - `sse.weather.stir_horizon`: a_h = min(n_d · ln 2 / λ, 2τ) (Aref 1984, doi:10.1017/S0022112084001233).
  - `sse.weather.eddy_mixing`: one eddy size's spreading rate K = c_K s u L B², L = min(u/|ζ|, W/2), c_K = 0.22 (Ferrari and Nikurashin 2010, doi:10.1175/2010JPO4278.1).
- **Pack** `base-weather` `stirring`: `stir_reads` 3 (young cloud's reads), `stir_face_px` 1024 (the face the horizon counts pixels on).
- **`sse-weather/src/mixing.rs`**: `blocks_strain` (λ = Σ share · u / (W/2), band average), `doublings`, `read_ages` (equal slices of [0, a_h], each read at its middle, weighted by its exact share of e^(−a/τ)), `edge_mixing` (K on each of 513 edges, held and free), `mixing_profile`, and `mixed_rows`, the tridiagonal solve of P − τ (1/cos φ) d/dy(cos φ K dP/dy) = S̄.
- **Weather op** `want: "mixing"` gives the profile; the carry table (`want: "carry"`) gives `stir_horizon_days`, `read_ages_days`, `read_weights`, `old_weight`, which JB4 reads.
- **Renderer** `packages/renderer/src/mixed-face.ts`: `mixedRows` (the kernel's solve) and `mixedFace` (row means in linear light with storms left out, solved on the profile's 512 rows, every pixel its row's colour, the face kept inside each storm's outline and blended out by 1.5 radii). Not yet shown in True: that is the next step, behind the stirring switch.

## How c_K was set (scratch runs, not kept as tests)

The kernel's own carried paths (Jupiter, Saturn, Neptune; 400 to 800 parcels, 2 to 40 days, jets free) spread north and south at:

| | measured free K, m²/s | λ from paths | λ from the blocks |
|---|---|---|---|
| Jupiter | about 4.7e5 (4.5 to 5.4e5 from 2 to 8 days) | doubling about 7 d | 3.7 d |
| Saturn | about 5e6, falling with time (4.5, 6.1, 3.0e6 at 2, 4, 8 days) | | 13.2 d |
| Neptune | about 3.6e4 | | 13.2 d |

- `c_K u W` fits none of them with one constant: the blocks' Σ share u W is 1.95e7 on Jupiter, 8.2e6 on Saturn, 1.55e7 on Neptune, so c would be 0.024, 0.6 and 0.0023.
- With the shear-limited length L = min(u/|ζ|, W/2), c is 0.41 on Jupiter and 0.12 on Neptune; the block holds their geometric mean, 0.22, each within a factor 2. Saturn's paths are dominated by its storms' circulation (ten times any eddy form) and are left out.
- Measuring the paths at run time was tried and dropped: about 100 s on Jupiter even natively.
- The doubling time from the blocks is within 2× of the paths' own (parting north-south; parting by total distance reads the shear, 2.3 days, and was wrong).
- Fudge row: "The mixed face's spreading rate and the stir horizon" (`docs/fudges/0300-…/jb3-mixed-face-spreading-rate.md`).

## Numbers on main (with EP1)

| | doubling | horizon | τ | old share | read ages (days) |
|---|---|---|---|---|---|
| Jupiter | 3.1 d | 13.1 d | 64.5 d | 0.82 | 2.2, 6.6, 10.9 |
| Saturn | 11.1 d | 49.1 d | 56.7 d | 0.42 | 8.2, 24.6, 40.9 |
| Neptune | 13.2 d | 26.6 d (2τ cap) | 13.3 d | 0.14 | 4.4, 13.3, 22.2 |

Jupiter's area-weighted free K over all latitudes is 1.39e6 m²/s, inside the measured 1 to 7e6 (the design's absolute check); the dip in the wind on the equator, between its two equatorial jets, is a turning point but holds nothing, as it should; its most is 1.51e7 inside the bands, and on each of its twelve eastward jets below 60° the held rate is nought (the free rate there is not).

## Checks

| Check | Result |
|---|---|
| Read shares and the old share sum to one (to 1e-12); younger slices hold more | pass |
| No spreading: the mixed face is the face; spreading keeps the cos-weighted mean | pass |
| A fully held edge: nothing crosses it (each side keeps its own value to 1e-12) | pass |
| Jupiter: bulk free K in 0.3 to 20e6 (absolute); horizon under 2τ; on every eastward jet below 60° the held rate under 1% of the free one (absolute); over a quarter of edges above a tenth of the most | pass (1.39e6; held over free 0 on 12 jets); red (1.0) with the hold left out. A first version compared the least edge with the most, which the poles' nought passed with no hold at all; replaced |
| Renderer's rows match the kernel's on Jupiter, Saturn and Neptune within 1e-9 | pass; red (off by 0.11) with the cos φ factor dropped |
| Every row of the mixed face is one colour; a storm keeps its own face | pass; red with the storm keep removed |
| The kernel's fixture `tests/fixtures/weather/mixing.json` is current | pass |

The profile carries the giant's radius, so the renderer needs no second call. The carry fixture was re-blessed for the table's four new fields (no other value moved). Two new reach lines (`tests/golden/reach/G/sse.weather.eddy_mixing.txt`, `stir_horizon.txt`: computed with real constants, cannot follow a changed universe). `tests/golden/contract.jsonl` is unchanged.
