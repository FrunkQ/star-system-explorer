# AT3: coming in, joining while turning, many on one station, and moving propellant

Thread "Attach and detach ships on screen", 27 Dec 2026. Follows AT2.

Alex, 27 Dec: "so hm can extend and spin and blip-a matches it", "and reconnects the tube"; "that is a standard docking and undocking
feature and can be used in any dock and undock maneuvre"; "stations can attach many ships".

## Built

- **Coming in over a time** (`crates/sse-trigger/src/stand.rs` `Coming`; `mount_construct` `berth.come`). The craft lines up round its
  carrier, then goes straight in. `ships_at` hands over the path (`held.come`) and the picture works out every moment of it. Let go on the
  way, it stays where it got to, with no push.
- **Matching a turn.** A carrier that turns is matched on the way in, so the doors meet still against each other. Joined, the two turn as
  one: block `sse.ship.join_momentum` keeps the turning of both about their shared balance point, so a small craft joined to a turning big
  one slows it by its share. It is a block anyone can edit.
- **Turning by itself.** Op `point_construct` says which way a free craft points and how fast it turns, brought up evenly over a time, dated
  to the exact second. A date in years is up to a minute out at this age, which is why a heading given just after letting go used to be lost.
- **Many on one carrier.** Every door, and every spot along a long hull (`berth.ts` `spotsAlong`), holds one; each is attached and let go
  by itself. A dozen are tested in the kernel. 96 craft round a world are drawn, those that hold or are held first.
- **Moving propellant** (`PumpRow.svelte`, op `transfer_propellant`). Under Attach on either card: which way, how many tonnes, and what each
  one's tanks hold before and after. It moves no more than there is or than there is room for. The op gains `from_held_t` and `to_held_t`
  (what a tank never set holds: its build says) and `authored` (a hose was run, so the mount need not name the line). Where only one of
  the two has a kept weight, that one changes; the other's is its build's and follows its tanks.
- **A setting with its own technology.** Its own ladder is read alone; a pack that only adds advances keeps the built-in one beneath it.

## Mended on the way

- A craft's kept propellant is in kilograms and was handed to the ship sums as tonnes (`aboardOf`), so a design's craft with a set level was
  a thousand times too full.

## Checks

`stand_tests.rs`, `budget_tests.rs`, `pair_tests.rs`, `tech_tests.rs`, new cases at the end of the `compound` area and one in
`compound-budgets`, `come-in.test.ts`, `attach-ships.e2e.mjs`.

## Not done, and known

- Fudge rows F-AT3-come-in, F-AT3-match-turn, F-AT3-joined-axis, F-AT3-third-craft, F-AT3-hose.
- Both craft must be round the same world to be attached from the card.
- Let go between the stars, a craft copies its carrier's voyage. It becomes a free drift at the carrier's place and speed once PR 1400, which
  works those out, is in.
