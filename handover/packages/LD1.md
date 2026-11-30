# LD1: the light door

Track LD (one door for light at a place). Design: `handover/design/SSE4-megastructures-design.md` sections 9, 10.1, 10.2 and 15 (Alex, 29 Nov 2026: "Yes to all", questions 2, 3 and 11). Built 29 Nov 2026. Needs nothing.

## What it makes possible

Every part of the code that wants the starlight reaching a place now asks one door, per band of light. The door starts as exactly the old sums, so nothing anyone sees has changed. What changes is that the next things can be built once instead of in every reader:

- **Something in the way of the light** (a swarm round a star, a shell, a sunshade far from any one world): one `Between` entry dims that star's light, in the bands it blocks, for every reader at once (climate, ships' power and hull heat, light descriptions, sensors).
- **Light added at a place** (ringshine SH2, planetshine SH3, mirrors, lamps, city lights): one `Added` entry, counted in the bands it lies in.
- **Per band, not one number**, so a swarm that turns visible light into infrared can keep a world warm while starving its life of free energy (LE 3.1).
- **The rule**: no new code works out light at a place for itself, held by a ledger that may only shrink (CI and `scripts/check.sh`).

## What landed

- **`crates/sse-light-door`** (needs only `sse-core`, so every crate can reach it, including `sse-nav`, which has no physics in force).
  - `Door::open()`: nothing in the way, nothing added. `with_between`, `with_added` for the slots.
  - `Door::w_m2(band, sources, law)`: the light arriving in a band, W/m², the fast form. `whole_w_m2` for every wavelength.
  - `Door::light_at(band, sources, law)`: the same, with each source's share, the light added, and notes saying what dimmed or added light and what was left out.
  - `Source { name, luminosity_w, distance_m }`: a source's light in the band asked, at the date asked (the caller reads its own star's life line), and its distance.
  - `Band { from_m, to_m }`, `Band::ALL`. A transmission counts when its band covers the band asked; an addition when it lies inside it. One that only partly overlaps is named in the notes and not applied, until sources carry spectra (MG3). Nothing uses a part-band entry yet.
  - The law is handed in: `sse_light_door::inverse_square` (S = L / 4πd², written out) for callers with no physics in force, or the block `sse.climate.insolation` in force for callers inside a kernel call, so an edited universe reaches it (ER). A test (`sse-surface`, `the_door_law_is_the_shipped_block_to_the_last_bit`) shows the two agree to the last bit for the shipped block.
  - `dilution(d)`: 1 / 4πd², for a target seen from afar whose own description holds everything round it (observing).
- **Shade stays where it is** (design 10.2): bodies and rings local to one world stay in `sse-climate/src/shade.rs`, read after the door. Things that enclose a star go in the door's `Between` list.

## Sites moved behind the door (10 of the 22 the scan finds, plus one the scan cannot see)

| Site | Reader | Band |
|---|---|---|
| `sse-kernel/src/nav.rs` `flux_at` | a ship's sunlight at a body | all |
| `sse-nav/src/hazards.rs` peak flux | hull heat along a course | all |
| `sse-nav/src/drift.rs` periapsis flux | a drifting ship's orbit too hot | all |
| `sse-nav/src/lib.rs` `NavSystem::starlight_w_m2` | the one ship door the three above use | all |
| `sse-surface/src/starlight.rs` | every world's climate (CS1), every star of a binary as a source, the block in force as the law | all |
| `sse-light/src/emit.rs` `lit_by` | a body's light description (insolation, and which source the wind comes from) | all |
| `sse-light/src/observe.rs` (two) | a target's spectrum seen from afar (`dilution`) | per wavelength |
| `sse-sense/src/lib.rs` `flux_in` | a sensor's flux in its band | the sensor's band |
| `sse-hazard/src/lib.rs` hull heat | the hazard map's hull temperature, the block in force, a block error still stops the reading | all |
| `sse-place/src/model.rs` | a placed planet's light in Earth's units | all |

## The ledger (`handover/packages/LD-light-sites.txt`, 12 sites in 8 files)

`scripts/audit-light-door.py` scans for light spread over a sphere (`4.0 * PI * d * d` with a word for light near it), inverse-square ratios with a word for light, and the spreading block run outside the door. `--check --base origin/main` fails on a new site and on a ledger that grew; `--shrink` takes in a moved site and refuses to raise a count. Exceptions (exact lines, with reasons): the block handed to the door as its law, a giant's own light over its own surface, the Earth unit in `sse-place`, absolute magnitudes (defined at 10 pc), and solar storms' particles by distance (not light). Tests: `scripts/test-audit-light-door.py` (seen red on a new site, on a moved site left in the ledger, on a grown ledger).

Left on the ledger, each to move when its owner next touches it:

- `sse-formation/src/early.rs`: XUV fluence (needs the sheet's XUV band handed in) and the formation flux in Earth units (a ratio, `l / a²`).
- `sse-survey/src/lib.rs`: a watched star's visible light (needs the sheet's visible band; `sse-survey` cannot read it yet).
- `sse-kernel/src/galaxies.rs`: a galaxy's light at cosmological distance (luminosity distance and redshift; the door has no cosmology yet).
- Ratios in Earth or Sun units, `L / a²` (`sse-nav/src/courses.rs` sails, `sse-small/src/comet.rs`, `sse-surface/src/climate.rs`, `sse-surface/src/lib.rs` (two), `sse-time/src/epoch.rs` (three)). Moving one changes its arithmetic (a different order of operations), so its last digit may move: an area re-bless for its owner, not this package.

Not caught by the scan, and known: a `1 / 4πd²` written with no word for light within three lines (the second site in `observe.rs` was one; it moved anyway); the diffuse sky glow in `sse-sky/src/glow.rs` (an integral along each line of sight, a different sum the door does not hold yet).

## Goldens

None moved. The door does the same operations in the same order as every site it replaced: it starts its sum from -0.0 as Rust's `Iterator::sum` does, and a dark source adds +0.0 as the climate's own sum did. Edge cases that differ, none reachable in any fixture: a source with negative luminosity now gives no light instead of negative light; a source at zero distance gives no light instead of infinity (ships at the star's centre are caught first by "falls into the star"); a body whose every lighting source sits at zero distance gets +0.0 where it had -0.0. `scripts/check.sh` passed with every golden as it was on main.

## Integration points

- **SH2, SH3 (shade thread)**: ringshine and planetshine are `Added` entries on the door at a moon or planet; today the climate's `starlight_w_m2` builds an open door itself; LD2 hands it the world's door instead. LD2 in the design.
- **MG3 (light thread)**: a swarm's intercept is a `Between` on its star for every reader beyond it; sources gain spectra so part-band entries apply.
- **Every thread**: new code asking for starlight at a place calls the door. The CI step "no new code works out starlight for itself" fails otherwise.
