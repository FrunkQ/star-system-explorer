# GU3b Big landforms as facts

Thread "Stamp big landforms into world heights" (6 Dec 2026). Design `design/SSE4-ground-up-close-design.md`
section 4.0: "a row's features larger than the fact floor are stamped into the kernel's height as one more term
of the height function, beside craters". Follows GU3 (`packages/GU3-ground-character.md`).

## What it does
- `crates/sse-surface/src/stamps.rs` (a child of the atlas module): the landform table's features from the
  smallest size the fact floor's tiles carry (`landforms::carried_min_m`, Nyquist times the floor spacing, about
  300 m) up to the rows' tops are stamped into tile heights.
  - Classes double from there. A level carries a class when its own smallest feature fits, so class `j` enters `j`
    levels above the floor (the same rule as craters).
  - One candidate a cell per class, at a keyed place, chosen by the same draw as below the floor
    (`landforms::decide`, now shared with `landforms::place`).
  - A candidate reads the land as the level just too coarse to carry its class holds it, with the larger classes'
    stamps on it: their height, their slope, and the rows they switch on. So rows chain without new code (a scree
    row under a mesa's cliff) and a stamp never depends on which tile asked.
- `Atlas::build` adds the stamps beside craters and the regime's landforms. A tile tags the rows it holds
  (`landform:<row>`). `Atlas::tolerance_m` gains the stamps' term.
- `Atlas::ground_base` is the material, cover, age and river code of one place, taken out of `build` unchanged:
  no existing tile hash moved. A row's read uses it at any place.
- `Survey`'s atlas gets `with_landforms` last in the chain (`survey.rs`).
- Speed:
  - Coarse land is gathered per region of a level about 256 samples across.
  - The decided cells and that land are kept in the atlas across tile builds (both pure; reset by every `with_*`).
  - A cold quick floor tile costs about 6 ms against about 3 ms without stamps. Neighbours reuse the work.
- GU3's read: the drawn ladder is now the table's (from 1 m, never the ask's), so every window draws the same
  world. It stops where the stamps start, closing a 100 m to 300 m gap: below, the floor tiles could not carry a
  feature and the ground read did not draw one. The site read lists the stamped features in the window
  (`stamped`, with `stamped_from_m`), and their `then` rows switch on round them.
- Table: rows given real tops above the floor (mesas to 10 km, fault scarps and wrinkle ridges to 20 km, fans
  and moraines to 10 km, playas to 20 km). Two new rows: `cinder-cone` (200 m to 2.5 km, Wood 1980; under air below 10 bar) and
  `small-shield` (1 to 20 km, Guest et al. 1992).

## Goldens
- Core (`tests/golden/contract.jsonl`): no line moved. The core requests read no tile fine enough to carry a stamp.
- The core request list is closed by the `the_core_sequence_is_closed` guard (`CORE_CASES`). So the landform cases
  went into a new area, `landforms` (`tests/contract/areas/landforms.json`, golden
  `tests/golden/areas/landforms.jsonl`). It covers a floor tile and a site read on Io (twice), Venus (twice), Mars
  (twice), Earth, Triton, the Moon and Europa. Eight of the ten sites hold a stamp in the kernel's own seeds.
- `ground` moved on purpose: the drawn ladder is the table's now, rows have new tops (the size law's shares
  shift), and reads gained `stamped` and `stamped_from_m`.
- No crate golden moved.

## Tests
- `stamps_tests.rs`:
  - a stamp is the same in every tile its footprint touches, at every level that carries it;
  - a cold cache builds the same hash;
  - stamped tiles keep within their parent's tolerance (the entering class and a carried one).
- `census_of_stamps` (ignored) counts the stamps over a grid of floor tiles per fixture world.

## What read oddly on real worlds, and what was fixed at the cause
- First census: Venus got the most cinder cones (10 in 580 km² of sampled tiles), and Triton held a 9.5 km fault
  scarp 477 m tall. Both were missing physical inputs, not knobs (coordinator, 6 Dec). Fixed in the rows:
  - `cinder-cone` now reads `pressure_bar` (0 to 10 bar). Thick air stops the gas bursting the lava into clots
    (Head and Wilson 1986).
  - `fault-scarp` gets the same strength-over-gravity cap as the other tall rows (`relief_cap` 0.02 of the
    world's largest relief).
- After the fixes Venus has no cinder cones. Triton's scarp is still 477 m: the cap applies, but at
  Triton's gravity (0.78 m/s²) its ice holds about 24 km of relief, so 2% of that allows it. If that looks
  too tall, the question is Triton's `max_relief_m` (the surface layers' strength rule), not this row.
- Earth's sampled tiles hold a 2.2 km fault scarp and, in the kernel's seeds, star dunes in the Sahara band.
  There are no mesas or fans: the quick fixture's Earth has little steep dry ground at the sampled places.
- The Moon gets only secondary-crater chains and Mercury nothing; airless rows above 300 m are few by design.
- Small shields fire on Io and Venus (and one on Mars) from material and age only. No heat flow is read.
- Stamps are rare everywhere at today's densities (a handful per 500 km²). Every count is a fudge row.

## Fudge rows
`GU3b-broad-land` (rows read the broad land: no keyed small craters, no season), `GU3b-tolerance` (a bound from
the steepest and sharpest profiles), and `GU3-landform-rows` (sizes above the floor, new rows).

## Crater ejecta ends without a step (9 Dec)
- The "folded slab" creases on Mars (found by "Build ground materials and rocks" in the trailer's dusk pan at
  -5.4, 137.8) were not stamps: nothing is stamped within 4 km there. The floor heights carried thin arcs: every
  crater's ejecta (`rim exp(-3 (r-1)^2)`) was cut off at its reach, 2.2 radii, where it still stood at 1.3% of the
  rim. Round a 100 km Mars crater (rim about 2.6 km) that is a 35 m step in an arc 110 km from its centre, and on a
  cratered world the arcs cross everywhere. The ejecta now fades to nothing from 1.7 radii with a smoothstep, so the
  height is C1 at the reach. Test `ejecta_ends_at_the_reach_without_a_step` (absolute: under a metre just inside the
  reach, no 10 m sample pair differs by 2 m); red before the fix.
- Goldens moved on purpose: `surface-impacts.json`, `surface-cover.json`, areas `ground` and `landforms`, and six
  core lines in `contract.jsonl` (every crater's outer ejecta changed).
