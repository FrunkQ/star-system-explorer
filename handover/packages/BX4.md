# BX4: what the accretor does (novae, type Ia, X-ray binaries)

Thread "Draw binary mass transfer and flares" (29 Nov 2026), track BX (`handover/status/binaries.md`). Alex, 29 Nov: the variable star and mass transfer work and its pictures come before the flash layer for supernovae, novae and variables (thread "Flash supernovae on large maps"), which reads the novae from here.

## Kernel blocks (`formulas/star.json`)

| Block | What | Source |
|---|---|---|
| `sse.star.nova_ignition` | The hydrogen layer's mass when it ignites, ΔM = 4π R⁴ P_crit / (G M), and the time between novae ΔM / Ṁ. P_crit 2e18 Pa (2e19 dyn cm⁻²) is a model | Fujimoto 1982; Truran and Livio 1986; Townsley and Bildsten 2004 |
| `sse.star.nova_peak` | Peak absolute magnitude −8.3 − 10 log(M/M☉), the days to fade three magnitudes 51.3 (M/M☉)^−½ ((M/M_Ch)^−⅔ − (M/M_Ch)^⅔)^{3/2}, and the peak's light (IAU zero point) | Livio 1992 |
| `sse.star.white_dwarf_burning` | What a white dwarf keeps: nothing below half of Ṁ_cr = 0.75e-6 (M/M☉ − 0.40) M☉/yr (novae), all up to Ṁ_cr (steady burning), Ṁ_cr/Ṁ above (a wind) | Hachisu, Kato and Nomoto 1996; Nomoto et al. 2007; Yaron et al. 2005 |

The pair stepper runs these three blocks, held for its loop (`WhiteDwarfLaws` in `pair.rs`), so an edit to a block reaches the novae. Until 22 Dec 2026 it ran Rust copies of them in `sse_atoms::binary`; those are deleted (see "Off private Rust" below). Tests check the blocks absolutely: the layer's weight over its area is the ignition pressure; Livio's −8.3 at one solar mass and 15.6 days; a 1.0 solar mass white dwarf burns steadily from 2.25e-7 to 4.5e-7 M☉/yr and keeps half at 9e-7. At these values a 1.35 solar mass white dwarf fed 1e-7 M☉/yr goes off every 20 years or so, as RS Ophiuchi does.

New kinds: `nova.ignition_mass`, `nova.recurrence_time`, `nova.peak_magnitude`, `nova.decline_time`, `nova.peak_luminosity`, `nova.kept_share`, `nova.regime`.

## The pair stepper (`crates/sse-time/src/pair.rs`)

- **A compact accretor keeps gas now.** Before this, a white dwarf, neutron star or black hole kept none. `compact_takes`:
  - A white dwarf keeps the burning block's share. It saves gas for novae, burns it steadily, or burns it with a wind.
  - A neutron star (12 km) or black hole (0.1 of rest energy) keeps gas up to its Eddington rate (`sse.feed.eddington`'s sum) and shines in X-rays at η Ṁ c².
- **Rows** carry `accretion`. It gives the kind and the share kept. For novae it also gives the recurrence, the ignition mass, the peak magnitude and light, and the decline days. For an X-ray binary it gives the disc's light.
- **Events** `novae`, `steady_burning`, `wind_burning` and `x_ray_binary`, each told once and dated when it began, with its numbers at its busiest.
- **Type Ia.** A white dwarf grown to 1.38 solar masses explodes (`type_ia`, Whelan and Iben 1973) and leaves nothing. Its companion flies off at its orbital speed and ages alone (the line then has one star).
- `white_dwarf_radius_rsun` moved out of the life line's white dwarf phase into its own function in `sse-formation` (same sum).

## The read for the flash layer

New op `read_novae {node, from_myr, to_myr, z?, seed?, limit?}` ages the pair as `age_pair` does. It then answers `NovaRead`:

- `spans`: each span of novae with its white dwarf, recurrence, peak magnitude, light, decline days and count.
- `outbursts`: the first `limit` novae (100 if left out), dated by the pair's age.
- `total`: how many go off in the window.

Between two rows the white dwarf fills its layer at that row's rate and goes off each time it is whole. How full it starts is drawn from the seed by its address (stream `time.pair.nova.v1`). The layer carries from row to row and starts again after a pause. `sse_time::pair::novae_in` does it.

## What it does now

| Pair | Story |
|---|---|
| 5 + 2.2 at 5 au | A common envelope at 115 Myr leaves a 0.68 solar mass white dwarf close in. From 892 Myr the companion swells and feeds it: classical novae (every 2200 years at their busiest, peak −7.3), then steady burning and a wind as the flow grows. It explodes as a type Ia at 898 Myr, and the 0.89 solar mass companion leaves at 189 km/s. |
| 2 + 0.4 at 1 au (the BX3 cataclysmic variable) | Novae every 50,000 years at their busiest (peak −5.3), keeping nothing. Through the first rush of gas the white dwarf burns steadily and grows from 0.45 to 0.50. |
| 40 + 8 at 2 au | After the 40 becomes a 10 solar mass black hole, its companion feeds it: an X-ray binary at its Eddington limit, 1.3e32 W, keeping 1 per cent. |

## Checks

- `cargo test -p sse-atoms nova` and `cargo test -p sse-atoms white_dwarf_burning`.
- `cargo test -p sse-time pair_tests`:
  - `a_fed_white_dwarf_flares_grows_and_explodes` (seen red without the wiring, and without the type Ia);
  - `novae_on_a_cataclysmic_variable_and_x_rays_from_a_black_hole` (absolute: the X-ray light is no more than the Eddington luminosity);
  - `the_novae_of_a_pair_are_read_by_date`.
- Area `pairs` gains two `read_novae` cases (one refused for a bad window). The pair lines' references and stand-ins grew (the new blocks, Whelan and Iben, the Eddington feed); no number in them moved, and the core golden did not move.
- `read_novae` takes a date, so it is declared in `packs/base-time` as process `pair.novae` (a stream paced by each fed white dwarf's own recurrence). That moves the time golden's manifest digest only (`tests/golden/time.json`); its run digest and events are unchanged.
- `braking_and_waves_make_a_cataclysmic_variable`: for a while its bound on the middle rate below the gap was read from 5e-12, not 1e-11, because of a stepping fault. The fault was closed on 29 Nov and the bound is back at 1e-11 (see BX3.md, "The driven dwarf's radius").

Fudge row: `docs/fudges/0300-.../sse-time-pair-rs-accretors-bx4-novae-and-x-rays.md`. All values are unverified until the paper search returns on 1 Dec 2026.

## Not done

- Nova pictures (the star close-up and the system view): next.
- Retention by rate and mass from model grids; a hot white dwarf's radius; helium novae; dwarf novae (disc instability) and X-ray transients.
- Novae for systems the flash layer has not aged: a population read (how many cataclysmic variables a region holds) waits on the binary fraction joining the stars.

## Off private Rust (22 Dec 2026)

Thread "Move novae off private Rust code". Alex, 22 Dec 11:19 UTC: "3 Yes", to "Novae moved off the private Rust code".

- Deleted from `sse_atoms::binary`: `nova_ignition`, `nova_peak`, `white_dwarf_burning` and their shipped numbers. `compact_keeps`, `compact_takes` and `giving_now` run the blocks in force; a block that fails now stops the read with its reason.
- Ten pairs print the same life stories before and after. The core golden did not move. In the `pairs` area golden six recurrence times moved by their last digit (1 part in 10^16), because the block multiplies R⁴ in another order; blessed, and the generator epoch raised by `2026-12-22-novae-by-their-blocks`.
- `an_edit_to_a_nova_block_reaches_the_novae` ages one pair under edited blocks: twice the ignition pressure doubles every recurrence and layer, a peak a magnitude brighter shows in every nova, and a steady band with no floor leaves no novae. Seen red on the Rust copies.
- Ledgers: block copies 82 to 76 pairs, Rust laws 1,020 to 1,019.
- Still Rust: the pair stepper's other copies in the same file (Eddington rate, overflow rate, thermal timescale, gravitational wave decay, magnetic braking, kick jump) and the disc's two (`circularisation_radius`, `hot_spot`); they belong to RB4. The type Ia mass and "below the band nothing is kept" are as they were.
