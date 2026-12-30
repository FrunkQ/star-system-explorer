# OC3: currents right round the world

Thread "Check ocean currents on water worlds" (30 Dec 2026), branch `claude/project-thread-8e24ds`. Track status `handover/status/ocean-currents.md`.

## Why
Alex, 30 Dec: "did we lose ocean currents on water worlds?", "criven by underwater tarrain?" and "do we SHOW the currents still om terrestrial world maps with liquids?"

Looked at in the browser on main 553847c1: the planet map draws the currents by default on Earth (75 lines) and on a made-up world with land (82 lines). It never drew any on a world that is all sea, because every line OC1 draws belongs to a gyre and a gyre needs a coast. The climate's "why" credited gyres there all the same.

## What it does
1. Block `sse.ocean.round_current`: where a circle of latitude is all sea, the wind's push goes down to the floor by the eddies (Johnson and Bryden 1989), which cannot quicken past their own limit (Marshall and others 2017), and is taken up there by friction and by pressure on ridges (Munk and Palmen 1951), as the square of their height over the depth. No iteration.
2. Block `sse.ocean.round_steering`: the current keeps f/F, F the depth its flow fills (Killworth and Hughes 2002), so a rise turns it toward the equator and a basin toward the pole; a very deep sea hardly turns it.
3. `sse_climate::ocean::round_current` reads both from the climate's own stress, wind, sea temperature and eddy mixing. The heat is untouched: a current round its circle carries none across latitudes, and what the eddies carry was already in the climate at the same mixing.
4. `sse_surface` `ocean_cover::round_lines` groups the open rows that run the same way, one line for each ten degrees, part `round`, with its speed (`speed_m_s`).
5. The planet map draws an arrow every thirty degrees and its caption says what kinds of current it shows and how fast.
6. `ocean::why` names only what a world has.

## Results
| World | Lines before | Lines after |
|---|---|---|
| All sea, 4 Earth oceans | 0 | 19: west in the trades (to 28 cm/s), east under the westerlies (to 35), slow west near the poles |
| Earth (real heights) | 75 | 77: one round Antarctica, eastward; one near the north pole |
| Titan given a methane sea | 0 | 18 |

## Honest gaps
Fudge rows OC3-ridge-drag, OC3-liquid-expansion, OC3-weak-southern-ring (Earth's ring 23 Sv against 173 measured) and OC3-round-lines-carry-no-heat.

A line's bend is drawn at most as wide as its own share of the current, so neighbouring lines never cross: a big rise bends the real current further than the map shows.

Titan's own lakes still have no currents: they are landforms its regime scatters near the poles on a world whose stated sea is zero, so its climate knows no liquid. Giving the climate a regime's lakes is a package of its own.

## Tests
`crates/sse-surface/src/ocean_cover_tests.rs`: an all-sea world (water, and methane) runs right round with the wind and its "why" says so; Earth's one southern ring runs east; the floor brakes and turns a current less in a deep sea. The first two were seen red with `round_lines` left out. `tests/ui/currents.test.ts`: the caption.
