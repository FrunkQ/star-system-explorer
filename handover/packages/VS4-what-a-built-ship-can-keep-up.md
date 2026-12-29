# VS4: what a built ship can keep up

Status: built 28 Dec 2026, thread "Plan voyages between placed systems", on top of VS3.

## The fault
Every ship built in the Shipyard was recorded as unable to hold a long burn (`build::record` wrote `sustained: false`), and one with nobody aboard kept a crew's 3 g limit. Voyages could not plan the Hail Mary's own trip without figures set by hand.

## What changed
**One rule for every build**, `crates/sse-nav/src/endurance.rs`:
- **A long burn.** Full tanks must last `ship_design.long_burn.hours` (base-ships, 1.5: one low orbit round a rocky world, the point past which a burn is no short kick) at the push she is flown at, and the radiators fitted must shed the drive's waste heat at that push. Fuel, heat and radiator area are the ship's own sums. The push is the drive's, or the crew's limit where that is lower, because the planner holds her to it.
- **Nobody aboard** (`crew: 0`): her limit is the push her joints are built for: what they take with the tanks dry (`breakup`'s `rated_dry_m_s2`), when her engines push hardest and her joints carry least. `ship_sums` gives `limit_says`, with the full-tank figure and what sets it. For the Beetle that is her engine: joints are sized from the engines on them, so nothing here says her metal could stand it. A build that does not say how many it carries is still taken as crewed, as everywhere else.
- `ship_sums` gives `short_burns`, the reason, where a build cannot hold a long burn.

**A gentle drive flies no straight line** (`courses::too_gentle`, also in the tour's legs). A torch course leaves out the star's pull, so it is refused where the push is weaker than that pull at the nearer end. This was already wrong for stated ships (a nuclear electric ship at 0.00006 g was offered one).

Fudge: F-VS4-long-burn.

Goldens: one line of `areas/ship-sums.jsonl` gains `short_burns` (a lander with empty tanks), no figure moved; epoch raised by `2026-12-28-a-ship-says-why-its-burns-are-short.md`. `contract.jsonl` did not move.

## Ships whose figures change (508 read, in every pack)
`cargo test -p sse-kernel --lib survey_of_built_ships -- --ignored --nocapture` prints them all.
- **95 now hold a long burn**: all 62 built Expanse ships, all 12 of the Longburn fleet, 10 Mothership ships, 6 For All Mankind craft (Unity, Ranger-1, USS Bradford, Kosmos-1, Sojourner-Titan, the Hyperion orbiter) and the 5 Hail Mary craft.
- **1 has a new limit**: the Beetle, 3 g to 13,992 g (500 g with full tanks, 28 times that when light). It is the only pack design that says it has nobody aboard.
- **No other ship changes.** The Liberator has 37 hours of fuel and no radiators, so she stays as she was.
- A first try drew the line at a flat day at full push. That left out 56 Expanse ships by minutes, and a day had no physics behind it.

## Checks
- `endurance_tests.rs`: radiators decide once the fuel lasts; the push asked is the one flown.
- `tests.rs`: 0.0005 g at 1 au is offered no torch flight and 0.0007 g is.
- `hail_mary_pack.rs`: from her parts alone the Hail Mary flies Sol to Tau Ceti in 15.3 years at home and 9.3 aboard, coasting; a Beetle comes back in 15.5 and 10.0.
- `expanse_pack.rs`, `blakes_7_pack.rs`: the Rocinante can, the Liberator cannot and says why.
- Seen red: with the old record and no pull check, the Hail Mary, Beetle, Rocinante and gentle-push tests fail.

## Left
- Historic craft mostly do not say how many they carry, so uncrewed ones still show a crew's 3 g. The spaceflight build script can read it from the flight records (nobody ever aboard: 288 craft), but that must wait: joints are sized for a craft's own engines and air, not for the ride up on its launcher, so Dragon would come out at 0.4 g and Progress at 0.6. The same gap means those craft break up far too easily (DS1). Joints need a launch load first (done in VS5, and the 288 marked).
- With a reserve kept, the Hail Mary's tanks do not let her burn all the way; the book's trip is shorter aboard. That is the pack's fuel load, not this rule.

The survey first read the spaceflight and Mars craft without the part files their packs hold, so it saw them with no engines. Read whole, the list above did not change.
