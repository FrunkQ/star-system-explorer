# LA1: can it land?

One answer for any craft on any world. A design says only what it is made of; the kernel works out the rest.

## What was built

- **What a craft is** (`crates/sse-nav/src/figures.rs`): its parts are laid out as the builder draws them and counted on one
  grid of small boxes. That gives its outline, closed volume, what it shows the air end on and belly on, its middle of
  mass full and empty, which face takes heat, which engines push from under it and which along it, and what it stands on.
  A figure no part gives is named in `unknown`; a missing weight of a small thing (a lamp) is only mentioned.
- **Whether it can land** (`landing.rs`): it is flown down by the landing's own code (`descent.rs`), full tanks first,
  then lighter, until one load comes down with nothing wrong. Four things are asked: it lives through the air, it slows
  down, it faces the right way, it has something to meet the ground with. The answer is yes (with the most propellant it
  can bring down), no (with each reason), or not known (with what is missing). Nothing is refused.
- **Op `plan_descent`** takes `{design: id}` or `{build, year?}` as its `lander` and adds `can_land` and `figures`. A design
  that states its own landing figures still flies on them, and its parts say whether it can. A deck with `catches` (a
  tower's arms) holds what has no legs.
- **Land screen**: every design is offered, landers first, with the answer in words above the flight.
- **Examples**: the page "Can it land?" of the Mars craft pack: one lands, one burns, one needs a tower.

## Checked

All 536 craft in every pack on an airless, a thin-air, an Earth-like and a thick-air world
(`figures_tests.rs`; `census` prints the table). 5 can land, 513 cannot, 18 are not known, nearly all for want of weights
and propellant in their packs. Starship V3's area, nose and width from its parts agree with its pack's own figures.

## Known gaps

- The real capsules' parts have no heat shield or parachute yet, so Apollo and Soyuz are told they cannot land (LA4).
- Winged craft are judged as if they fell; no runway is flown (LA3).
- "The most it can bring down" asks nothing of the hull's or the legs' strength (fudge F-LA1-from-parts).
