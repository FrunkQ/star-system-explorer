# CT5: one answer for "is it tidally locked"

Asked by the coordinator, 24 Dec 2026, after CT3 (PR 1302) found it: the climate went by the time tides take to lock a
world, so Mercury had an endless day side. The new `spin.host_locked` fact read its real turn and said it was free.

## What there is now

One function, `keeps_one_face` (`sse-surface`), which the envelope's `locked` comes from. The climate, winds, ground,
sea, life, dynamo, pictures and the `spin.host_locked` fact all read that. In order:

1. A known turn that is once an orbit (within 2%): locked.
2. A known turn held in a higher resonance (3:2, 2:1, 5:2, 3:1) on an orbit that is not round: not locked, however long
   the tides have had.
3. A day somebody set by hand that is neither: not locked, and the tides' time is said beside it (PU2b, 30 Dec 2026).
4. Else the time the tides take against the world's age, as before.

## Why a known turn does not simply win

The day in the record can be older than the orbit. A world the GM moves inward keeps its day fact, and "Reach it" has to be
able to lock it. A formed world's `body.rotation_period` is the turn it was born with. CT3's fact took a known turn at
its word, so it called a formed world close to its star free when its climate had it locked. That is put right here too.

## What changed

Of the Solar System's worlds, Mercury alone. Its solar day is 176 Earth days, no longer endless. Iapetus still
counts as free, because the record holds no turn for it and its own cold tides are too slow (the known puzzle, RB3b).

## Not changed

- The card still shows a formed, locked world the day it was born with. Its climate and winds already use the orbit's.
- `orbits.rs` asks the tides itself for a world with no day of its own, to know which face to draw. Those cases reach
  rule 4 in both places. It takes the break-up spin as the first turn where the climate takes the pack's, so a world very
  near the edge could still get two answers.

## Checks

- `a_known_turn_speaks_where_it_is_the_orbits_or_held_by_it`: Mercury free with the tides' time shown to be up; a round
  orbit, a five-hour birth turn and no known turn all locked; one turn an orbit locked however slow the tides.
- On the real Solar System, every world's fact equals its surface record's `locked`, and Mercury's is false.
- Each of rules 1 and 2 taken out in turn turns the first test red.

## Goldens

None moved, core or area. The epoch is raised all the same, because Mercury's climate in a saved campaign changes.
