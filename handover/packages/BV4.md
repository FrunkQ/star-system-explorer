# BV4: the time crate on the one body view

Track BV (`status/body-view.md`). Thread "Merge duplicate star records in time code", 20 Dec 2026.

## What was there

One step of an ageing run (`sse_time::epoch::Snapshot`, `StarNow`, `PlanetNow`) was copied three more times on
its way out:

- the protocol's `FateSnapshot`, `FateStar`, `FatePlanet`, filled field by field in the `look_ahead` op. The copy
  had already drifted: `FatePlanet` had no `unbound`, so a planet set loose by its star's collapse reached the
  screen still circling;
- the chronicle writer of a look-ahead's snapshots (`branch::derived`) and the write-back of a kept look-ahead
  (`adopt::aged_event`) each turned a snapshot into facts on their own. They had drifted too: one wrote
  `star.colour` and read the units off the data sheet in force, the other did neither; both matched planets to the
  spec by position, and both wrote a loosed planet's last orbit as if it still went round its star;
- `adopt::spec_from_facts` (the ageing model's system read off the facts) had its own star rule (a temperature, a
  mass, no `orbit.host`) and its own host rule (`orbit.host` equal to the star's address as text).

Moons were not in the time crate at all: a swallowed planet's moons stayed in the facts, circling nothing.

## What BV4 does

- **One snapshot shape.** `Snapshot`, `StarNow` and `PlanetNow` are the protocol's types
  (`pub use ... as FateSnapshot/FateStar/FatePlanet`); `sse-time` derives their TypeScript under its new `ts`
  feature, which the kernel turns on, so the generated files keep their names. A snapshot carries its date
  (`at_s`, from `branch::universe_time`) and each planet its address. The `look_ahead` op hands the run's snapshots
  over as they are.
- **One snapshot writer**, `sse_time::branch::snapshot_facts`, used by the look-ahead's chronicle events and the
  write-back alike: the star in SI from the sheet in force (with its colour), each planet by address, a swallowed
  planet only `body.engulfed`, a planet set loose only `body.unbound` (new fact, `fact-table.json`).
- **Moons step with their planet.** `PlanetSpec.moons` (addresses, optional) lists the bodies whose year is the
  planet's at any depth (`Bodies::year_of`). The kernel fills it from the open universe's facts in `look_ahead`
  before the request is stored (so a replay ages the same), whoever wrote the spec, and in `spec_from_facts`. The
  writer swallows or looses a planet's moons with it, in the snapshots, the `time.engulfed` event and the
  write-back. A kept planet's moons are not written: they ride on its orbit.
- **The body view's rules in the time read.** `spec_from_facts` reads the system through `Bodies`: the primary is
  the star (`is_star`) with a mass that goes round no other body; its planets are the bodies whose host
  (`host_of`) it is. `BodyView` gains `unbound` and `here()` (neither swallowed nor loosed); the climate's world
  list, the shade reader and the screen's scene (`make.ts`) leave out loosed bodies as they did swallowed ones.
- **Screens** (`ui-contract/src/fate.ts`): a snapshot's planet is matched by address, not label (two worlds may
  share a name), and a loosed planet leaves the chart with its moons.

## Behaviour that changed on purpose

- A kept look-ahead's write-back (`time.aged`) now writes the star's colour, as the look-ahead's own events did.
- A planet set loose is written `body.unbound` with no orbit, and leaves the system's readers.
- A swallowed or loosed planet's moons go with it.

## Goldens

- `tests/golden/time.json`: `run_digest` only (the run's snapshots now carry `at_s` and each planet's address).
  The chronicle head is unchanged: Sol's spec has no moons and no planet is loosed.
- `tests/golden/time-generated.json`: the four systems' `digest` lines, the same cause.
- `tests/golden/contract.jsonl`: unmoved (no contract case keeps a look-ahead with moons or a loosed planet).

## Checks

- `sse-time` `body_step_tests`: each snapshot's date and addresses; a swallowed planet's moons are written
  swallowed and a kept one's not at all; a loosed planet is written `body.unbound` with no orbit and takes its moon.
- `sse-kernel` `body_step_tests`: Sol read from its facts names the Moon with Earth and two moons with Mars; a
  screen-style spec without moons, Earth moved to 0.35 au, aged to 13 Gyr and kept with write-back: Earth is
  matched by address and swallowed, the Moon is written swallowed, Mars's moons are not. Seen red with the kernel's
  moon naming removed (the Moon's assertion fails).

## Left

- `sse_time::flow::StarNow` (one star of a pair as it is now) is a different, fact-built shape with an unlucky
  name; it goes with BV5's compact-body shape (`PathsAsk`/`FeedAsk`).
- Look-ahead snapshots still carry no world temperatures or surfaces (time track, TP11 remainder).
