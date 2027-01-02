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
- What is said is what is flown (1 Jan 2027). Of 14 craft with stated figures on four worlds, 14 answers disagreed with the
  flight beside them ("can land on the Moon" and a crash at 930 m/s). Now: thick air takes from stated engines what it takes
  from the parts' own; a yes is flown on the load it was judged with when the stated one does not come down; and where the
  stated figures land, parts that find fault in the air say nothing. Test `what_it_says_is_what_it_flies`.
- **Land screen**: every design is offered, landers first, with the answer in words above the flight.
- **Examples**: the page "Can it land?" of the Mars craft pack: one lands, one burns, one needs a tower.

## Checked

All 536 craft in every pack on an airless, a thin-air, an Earth-like and a thick-air world
(`figures_tests.rs`; `census` prints the table). On Earth 4 can land, 196 cannot, 336 are "not known yet", with what is
missing named. A no is only given where every part that matters is known: a pack that gives a craft's shape and total
weight (`structure_t`, all the real capsules and probes) says nothing of shields, chutes, engines or legs, so its craft are
never told no for want of them. The answers are held to the real record: `nothing_that_really_landed_is_told_it_cannot`
reads every landing in History of spaceflight's flight logs (82 pairs of craft and world) and in the Mars plan. Rovers are
carried down and told so; Starship and its booster are asked as they really came, into something that holds them. That test
found the bare hull's heat limit was the starlight a ship can shed, 1 W/cm²; the steel hulls now state their own.
Starship V3's area, nose and width from its parts agree with its pack's own figures.

## Known gaps

- The real capsules' parts have no heat shield or parachute yet: "not known yet" until LA4.
- Winged craft are "not known yet" in air, and the flight still shows them falling (LA3).
- A bare hull whose part gives no heat figure is still held to the ship's starlight limit.
- For All Mankind's landing shuttle and Titan probe are drawn with no legs, so they are told no though they land in its story.
- "The most it can bring down" asks nothing of the hull's or the legs' strength (fudge F-LA1-from-parts).
