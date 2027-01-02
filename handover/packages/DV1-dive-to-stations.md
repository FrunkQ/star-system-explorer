# DV1: ships dive to stations floating in deep air

Thread "Fly ships down to floating fuel stations", 1 Jan 2027. Plan (Alex: "Yes, all five steps"):
https://claude.ai/artifact/Fiv7NUJ1NVGJDCpYoZo9EB. Stands on PR 1570 (landings, with LA9) and the refuelling work (RF1 to RF4).

Alex, 1 Jan 2027: "You can drop it them can't you and get to refueling stations in aerostats"; "allow diving deeper to get the hull
creaking? And going deep on Venus. When at a planet an option to do that should be in the controls somewhere for GM and pilot if
enabled"; "We have the sound and stresses worked out"; and, ruled: "We don't destroy it. ... The GM can destroy a ship of course.
Always a GM deceiion. Although you could write a flow to connect overpressure to detonation".

## The sums

- `crates/sse-nav/src/dive.rs` `dive()`: any craft, from a parking orbit down to a level in any deep air, a stop there, and back. The
  way down and the climb are the landing and launch flights already there; nothing in it knows a class of ship or a named world.
  Down: the plain way in first, then steeper or shallower, then with some speed burned off first where the skin would not stand it.
  Up: six tries over load and throttle, the one that brings most back is kept.
- It gets out if it can reach any orbit. Where the orbit it came from is too far up for what it can carry, it climbs to a low one
  and says so (`low_orbit_m`).
- Too deep is a warning, never a no. `pressed` gives the pressure outside, the makers' rating, how near it the worst joint is
  (`strain`) and, to the game master alone, where it really gives way. The joints are `breakup.rs`'s own.
- `plan_dive` gives the verdict and, with a date, the two flights ready for `commit_flight`. A station takes the ship as docked; no
  station and it stands on its engines and burns fuel for it.
- Skimming is no longer free: `sse.flight.skim_kept` (k = 1 − v/u) is the share of scooped gas a ship keeps, so an engine slower than
  the orbit loses by it.

## On the record

- A dive is a `hop` with a path, then `docked` or `aloft` with `held`. `ships_at` gives `hop.air` (the whole way, and how far
  along) and `aloft.strain`.
- `hull.strain` is a kept value, written by the dive as it gets there and set to 0 on the way out. A rule can start on it
  (`range` on `hull.strain`, above 1). None is shipped.
- A station fills a ship from its stores, or from the air it floats in where that holds what the ship burns. Standing orders
  stop at stations afloat.
- A floating station says what weight of docked ships it holds up; any design can be put afloat.

## To see and use

- Dive, on the card of a ship at a world with deep enough air: how deep, or which station, the verdict, and "Watch it first".
- In the air: the whole way down as a film of 36 s with its rate in the corner and no sound, then the last of it at true speed with
  the sound. A craft staying down is seen on its engines or at its berth, and creaks by the sound already built.
- Postcards anywhere in a world's air, with what is there. A card of a station takes the ship docked at it along (it was left
  behind before).
- The Guillemot, a cloud diver, in the base parts pack: 50 m of hydrogen and 16 particle-bed engines. No other craft in the packs
  climbs out of Saturn. Two cards in the base postcard set: High Garden at Venus, Long Fall at Saturn
  (`node scripts/build-postcard-set.mjs --dives`).

| From the 1 bar level, full | Guillemot comes back with |
|---|---|
| Saturn | 5 t of 451 |
| Neptune | 23 t |
| Uranus | 39 t |
| Venus, from its clouds at 0.55 bar | 149 t |
| Jupiter | can't hold itself up: its engines push 0.59 of its weight |

The Kittiwake drop ship, in its armoured body (DS2, 2 Jan 2027), gets down to Venus's clouds and falls 350 m/s short of orbit
coming out, full. With its older, lighter body it got back. It still comes back from Titan. So both cards show the Guillemot.

Flown with LA9's climb, whose engines ease off by themselves in thick air. Fudge rows DV1-climb-loads, DV1-braked-entry,
DV2-docked-weight, DV3-creak.

## Checks

`cargo test -p sse-nav --lib dive`, kernel `dive_tests`, `packages/ui-contract/test/air-way.test.ts`, and in the browser
`tests/ui/dive.e2e.mjs`, `dive-seen.e2e.mjs`, `air-postcard.e2e.mjs`.

## Not done

- Moving from one level to another without going back to orbit first.
- Engine flames are not drawn in the air view.
- A station stop does not make up food and air, and a ship already docked is not filled again.
- The belly tiles of the Guillemot and every other craft weigh nothing yet: no source for them (the palette's own "to read").
- The pilot's own use of Dive waits for the players' screens; the control takes it as props.
