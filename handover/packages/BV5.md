# BV5: light, navigation and rings on the one body view

Track BV (`status/body-view.md`). Thread "Move light and navigation onto one body record", 20 Dec 2026.

## What was there

- **Three copies of one compact body.** The feed (`sse_light::feed::FeedAsk`), the light paths
  (`sse_light::paths::PathsAsk`) and a pair's disc (`sse_time::flow::DiscAsk`) each carried their own mass,
  surface, spin and field, and the light paths and the kernel's disc builder copied them field by field into
  the feed's. `DiscAsk` also carried the companion's rate, separation and mass beside them: a feed source by
  another name.
- **Two `StarNow`s.** `sse_time::epoch::StarNow` is one step of an ageing run (BV4 made it the protocol's
  `FateStar`); `sse_time::flow::StarNow` is one star of a pair as its facts stand, a different shape with the
  same name.
- **NAV's worlds read off the time spec.** `nav::from_system` took each world's mass from the spec, its day by
  re-reading the facts by hand, the star by a private lookup, and no field at all (`magnetic_moment_a_m2` was
  always none for a universe system, so every world's belts were the stand-in). A world set loose by its star
  (BV4's `body.unbound`) was still offered as a destination.
- **A ring's world from the screen.** `ring_structure`'s ask carried the world's mass, radius, J2 and moons as
  the screen had gathered them from the scene, so the kernel's answer was only as right as that copy.

## What BV5 does

- **One compact-body shape**, `sse_light::feed::Compact { mass_kg, radius_m, spin, magnetic_moment_a_m2 }`,
  flattened into `FeedAsk` and `PathsAsk` (the wire shape is unchanged) and carried by `DiscAsk`, which is now
  `{ feed: FeedAsk, around, feeding_s }`: the fed star as `Compact`, its donor as `FeedSource::Companion`.
  `sse-time` depends on `sse-light` for it (no cycle). The kernel's `feed_disc` hands the ask to
  `feed::describe` as it is.
- **`sse_time::flow::StarNow` is `PairStar`.** JSON unchanged (`pair_now` still takes `pairs`).
- **NAV's worlds from the view.** `nav::from_system` reads each listed world through `Bodies`: mass from
  `BodyView::mass_kg` (the spec's only when the row has none), radius from the built world, else the row, else
  mass-radius; day from `body.rotation_period`; field from `body.magnetic_moment`; the star's light, temperature
  and name from its view. A world that is not `here()` (swallowed or set loose) is left out. The spec still
  gives the list and the starting elements, which `one_ephemeris` replaces from where the chart puts each world.
- **A ring's world from its facts.** When a `ring_structure` ask's `key` names a world in the open universe with
  a mass and radius, the kernel reads its host (`RingHost::of`: mass, radius, `body.j2`, day) and the bodies
  that go round it as sculptors (`ring::host_and_sculptors`, the one host rule) from that world's own row;
  what the ask gave stands only for a world the universe does not hold. `RingAsk.host` may now be left out.
  A ring formation made is still read from its run: the cloud is formation's alone.

## Behaviour that changed on purpose

- A universe system's worlds carry their measured field into NAV, so their belts come from the field model
  rather than the stand-in where `body.magnetic_moment` is on record.
- A world swallowed or set loose is no longer a NAV destination.
- A ring asked by its world's address is shaped by the world's own facts and moons, not the screen's copy.

## Goldens

None move: `tests/golden/contract.jsonl` and every area golden are unchanged (no golden case carries a
world's field, a loosed world in NAV, or a ring asked by a world's address). The core golden lane was not needed.

## Checks

- `body_view_reads_tests` (kernel): Sol with Earth's field on record and Mars set loose: NAV's Earth carries
  8e22 A m² and Mars is gone; Saturn's ring asked with no host reads the same as with a 1 kg host, and Mimas
  marks it. Seen red with the view reads taken out: with the ring's
  host not read from facts the ask without a host is refused; with NAV's field read off, Earth's is none.
- `sse-light`, `sse-time`, `sse-small`, `sse-nav` suites unchanged and green.
- Old-shapes ledger shrunk: `sse-light/src/paths.rs` 1 to 0, `sse-time/src/flow.rs` 2 to 1.

## Left

- **BV5b, a small body is a body**: its temperature through the same door as a world's and its place on its
  orbit by the kernel, not the small-body crate's own walk. Not started here.
- `NavBody`, `RingHost` and `Compact` are still wire shapes with mass and radius fields (the ledger keeps
  `sse-nav/src/lib.rs`, `sse-small/src/ring.rs`, `sse-light/src/feed.rs`); NAV's Earth-unit fields go with the
  SI rename stage.
- The screen still sends a ring's host and moons (`views/system-3d/src/ring-read.ts`); it can stop once every
  ringed world it draws is in the open universe.
