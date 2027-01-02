# HA1: the air above the weather

Asked for by the coordinator on 31 December 2026, found by the launch pad work: at 52.4 km over the Cape the
engine's air pressed with 11.6 Pa. Measured air has 59 (US Standard Atmosphere 1976).

## What was wrong

A flight read its air from `sse.surface.air_column`. It cools with height to 0.1 bar, a typed number, and is
held at its coldest from there up. Earth's air was held near 180 K from 16 km to space. Cold air packs down,
so there was far too little of it high up. Air thinner than 0.01 bar was never cooled at all: Mars was as
warm at 50 km as on its ground. Nothing in the engine took in starlight up there, and there was no ozone.

## The mend, for every world

Above its weather each level is as warm as it must be to shed what it takes in (Robinson and Catling 2012):
the world's glow from below, and the starlight its own gases catch. The churned air cools as it climbs until
it meets that warmth, wherever that is. The typed 0.1 bar is gone from flights.

- **What catches starlight.** Methane, carbon dioxide and water vapour in twelve bands of a star's light,
  each in six parts by strength, worked out from HITRAN's lines. Ozone in three bands of ultraviolet and in
  visible light (Heays and others 2017).
- **What sheds heat.** What the climate counts already: its gas law, and the pairs and lines of the data
  sheet in ten bands. Without the pairs Jupiter at 100 hPa came out 50 K too warm.
- **Ozone.** How much comes from a world's oxygen and its star's warmth (Kozakis and others 2022, five
  stars). Where it gathers is Chapman's balance: where the light that splits oxygen gets to. No height is given.

Seven blocks in `formulas/air.json`; the sum is `crates/sse-air/src/high.rs`, the air by height
`crates/sse-surface/src/air_above.rs`. Launches, landings and hops now read one and the same air
(`air_over`); a landing had its own copy of it. A world takes under 5 ms, once for each flight.

## Before and after

Nothing here is set for any world.

| Earth, height | before, Pa | after, Pa | measured, Pa |
| --- | --- | --- | --- |
| 30 km | 738 | 1217 | 1172 |
| 52.4 km | 11.6 | 52 | 59 |

| World, at 1 hPa | after, K | measured, K |
| --- | --- | --- |
| Earth | 255 | 268 |
| Mars | 183 | 175 |
| Titan | 162 | 165 |
| Jupiter | 169 | 165 |
| Neptune | 122 | 130 |

With its methane lakes in its climate (TS2), Titan's weather ends at 19 km, its coldest air is 70 K near 40 km and it is
158 K at 150 km. Its air, like Earth's, lets a sea's vapour past the coldest level only as far as that level can hold it.

What it does to a flight, the same plan in the old air and the new:

| | before | after |
| --- | --- | --- |
| Earth, density at 30, 52 and 80 km | 1 | 1.3, 3.4 and 9 times |
| Capsule from orbit to Earth: peak heating, W/cm2 | 131 | 115 |
| the same: heat taken in all the way, kJ/cm2 | 11.8 | 13.2 |
| the same: hardest braking, g | 10.7 | 8.9 |
| the same: where the air begins to bite, km | 120 | 141 |
| Heavy lander to Mars, Gale: peak heating, W/cm2 | 3.5 | 3.6 |
| the same: hardest braking, g; propellant, kg | 4.5; 140 | 4.4; 145 |
| Starship's booster home: peak heating, W/cm2; landing propellant left, t | 5.4; 61.3 | 5.1; 61.1 |

A craft comes down through more air high up on Earth, so it slows sooner, higher and more gently. It is hot for longer.
Mars's air is colder and so thinner above 10 km than it was, and bites 22 km lower.

Ozone over Earth is thickest near 7 hPa at 7.6 parts in a million (measured: 8 to 10, at 5 to 10 hPa).

Auroras on worlds without measured high air (AU3, `fields.rs` `upper_air`) read the same air. On the test Earth the
commonest auroral electrons now stop at 119 km, where they fell to 95; the real green arc is brightest at 100 to 120.

## A fault in the climb planner that it brought out

In the new air Starship, its booster keeping 420 t back, was sent on a path that fell back into the sea. The planner looks
for its path in steps of 0.25 s and flies it in steps of 0.1. The best it found coasted up with a little more left over, on
the very edge of falling back, and the finer steps tipped it over. Now, when the pick does not get there, the planner looks
as closely at paths of the other kind, and takes the best that still gets there when steered a hair to either side
(`sse-nav` `ascend_from`). Starship then burns straight up, in orbit after 484 s. A climb whose pick held before is unchanged.

## Stored answers that move

- `surface-wear.json`, the test Mars alone: its ground was lit as if it stood where Earth does. Under its own sunlight
  (`star_au`, now given for the test Mars and Titan) wind and water wear off 4% less.
- The same test Mars and Titan, for the same reason: `ground` (3 lines), `landforms` (4), `living` (2), and the core line
  that draws Mars's frames. In its own light less of Mars's sand moves and its ground swings by 44 K at the point read, not 100.
- Flights through the thicker air: `floating` (2 lines), `flying` (1), and the core line for the probe at Titan.

## What is left out

- Fudge rows: `HA1-ozone-from-earths-chemistry`, `HA1-held-above-the-last-level`, `HA1-no-haze-heating`.
- The weather at a place and the height things float at still read the old air. Both stay below the height
  where the two part, but for the top of a very tall mountain.

## Data

`HA1-data/star-bands.csv` is made by `star-bands.py` beside it from HITRAN's open line lists.
`HA1-data/ozone.csv` holds figures printed in the papers it names, and means over bands of measured
cross-sections. Those were read through the data set of Wogan's photochem models, whose code is under the
GPL: nothing else of it is here.
