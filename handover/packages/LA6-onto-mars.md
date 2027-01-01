# LA6: parachutes on any craft, airbags, and a sky crane

**What a part says** (any part of any craft; `scripts/spaceflight/mars_landers.py` has two that do):

| Figure | What it means |
|---|---|
| `main_d_m`, `mains_n`, `mains_open_m`, and the same for `drogue` | a parachute the whole craft comes down on; `main_cd`, `main_most_mach`, `main_fill_s` where it is not of the usual kind |
| `drops_at_burn` | let fall as the engines light (a shield, a shell); its weight is the part's own |
| `lets_go_m` | what brakes it lets it go this high up, and it falls the rest |
| `cushion_m`, `cushion_g`, `cushion_even`, `cushion_across_m` | how far it squashes, the hardest jolt it may pass on, its mean push over its hardest, and how big it is once filled |
| `lowers_m` | lines its engines let it down on; what is under them needs wheels or feet |

How fast a cushion may meet the ground is a block, `sse.flight.cushion_speed`: v = sqrt(2 e a d).

**Against what really happened.** None of it was told to the sums (test `the_ways_onto_mars_come_down_as_they_really_did`).

| | Worked out | Real |
|---|---|---|
| Pathfinder, falling under its parachute as its rockets lit | 61 m/s | 61.5 m/s (JPL) |
| its rockets light at | about 90 m | 80 to 100 m (JPL) |
| it hits at, on its bags | 13 m/s, may be up to 24 | 14 m/s |
| Curiosity, as it leaves its parachute | 87 m/s, 0.8 km up | about 100 m/s, 1.8 km up: the real one kept height in hand to fly clear of its shell |

**Mended on the way.** Engines now reckon with the weight they let fall as they light, in when to light and in whether they can hold the
craft up. `tests/golden/nav.json` changed for that one reason: the stock Mars lander lights later and burns 121 kg in place of 149.
A craft with no hull part no longer tips at NaN degrees.

**On screen**: `packages/renderer/src/on-the-way-down.ts` reads the same figures and draws what is left of the craft at each point.

Not done: the real Pathfinder's rockets stayed lit as its line was cut, and solid rockets cannot be eased as ours are; the bounces after
the first touch; the lines pay out at once as the engines light, not in the last 20 m; the crane's eight flames are drawn as one; no sideways wind
on the parachute. Most weights are from memory and say "unverified".
