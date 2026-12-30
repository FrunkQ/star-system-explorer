# LB1: the ground a landing blasts

Alex, 27 Dec 2026: "will we get a blast zone where ships land?", "you have a lot more detail at ground level - huge
rocks", and "maybe another thread - one that does terraforming as that can change the ground permanently".

## What was built

- **Eight blocks of physics**, family `blast` (`packs/base-physics/formulas/blast.json`, written by
  `scripts/build-blast-blocks.py`): how hard the ground is to break, the jet where it lands, the gas running out along
  the ground, the soil it wears away with no air and with air, the pit it digs where it presses harder than the ground
  bears, the widest loose stone it rolls, and how far a foot sinks. Each can be opened, read and changed.
- **The scar** (`crates/sse-nav/src/blast.rs`): runs those blocks moment by moment over the last of the way down, on
  rings of ground, from the ship's thrust and nozzles, the world's gravity and air, and the ground's grain, depth and
  stickiness. Out comes one round dish, a pit where there is one, which stones went, how far the feet sank, and how much
  dust was in the air on the way.
- **Op `plan_descent` takes `blast`** (the ship's nozzles and feet) and answers with the scar. The flight is as it was.
- **The scar is a groundwork**, laid by the digging system on the drawn ground and in every kernel read alike. Two new
  things a groundwork can say: `spots` (each point its own round dent, nothing joining them) and `sweeps` (swept, not
  dug over: which loose stones are gone, and how far out the ground's old skin is gone).
- **On Edit and Play it is kept**, as one change with one Undo, dated, with the game master's own note of whose landing
  it was. On Explore, in a what-if and on the trying desks it is only drawn, and the line under the landing says so.
- **A lander keeps clear of big rocks**: a spot with a rock too tall to fit under its engines is passed over for the
  next, and the line says how high the rock was.
- **Swept ground shows from a distance** by its tone: brighter with no air, and the rock colour the dust hid under air.
- **Dust on the way down** (True): a flat sheet of rays with no air, gone when the engine stops; rolling clouds with air,
  which hang and thin. A picture only.

## Against real landings

`crates/sse-nav/src/blast_tests.rs`. Nothing was tuned to these.

| Landing | Ours | Seen |
|---|---|---|
| Apollo's lunar module | 3.5 cm deep, soil lifted out to 13 m, no pit | 3 to 12 cm deep (Metzger 2024); a faint brightening to 96 m (Clegg et al. 2014) |
| Apollo 12's feet, 0.9 m/s down | 1.5 to 7 cm, as its legs give 30 cm or 3 | 2.5 to 5 cm, one 10 cm (Scott et al. 1971) |
| The ground under a 25 cm foot, Surveyor 3 | 32 kPa | 20 to 60 kPa (Christensen et al. 1968) |
| Tianwen-1, Mars | a pit 0.69 m deep | 0.35 m deep, 1.5 m across (Luo et al. 2023) |
| InSight, Mars | dust gone out to 13 m | 15 to 21 m (Williams et al. 2019) |
| A 330 t Moon lander on 24 small engines 33 m up its hull (our guess at their thrust) | As its pack flies it: 4 mm swept and no pit; its main engines would sweep 7 cm and dig a 0.37 m pit 18 m out | not flown |

The Mars pit is twice as deep as the real one, and the block that grows it says so: it is not fitted. The far, faint part
of the Moon's blast zones is not worked out (fudge row LB1-swept-far).

A lander with engines of its own for the last stretch (`sets_down_on`, Starship's Moon lander) is asked for by those, at
their own height, and pushes no harder than they can (`HighEngines::burning`): the flight still flies its tail engines.
A design on its own legs dents the ground with their soles.

## The feet, mended (28 Dec)

The Turnstone, on 1.1 m legs, sank 2.3 m into the Moon. Two causes. The stop was counted over the legs' give alone, so
short legs meant a huge load all turned into depth: `sse.blast.foot_sinks` is now a balance of work, legs and ground
stopping the ship together. And the ground under a foot had Terzaghi's cut for freshly poured soil, three times weaker
than Surveyor 3 measured: `sse.blast.ground_strength` keeps that cut for the loose top a jet works on, and has
`settled_shear` for the ground under a foot. Jets, pits and sweeps are as they were.

## Damp ground (29 Dec)

A 111 t ship on four feet a metre wide sank 0.95 m into Earth's rained-on ground, and Starship 1.2 m beside its pad (a pad
itself never gives: a deck takes the jet and keeps no dent). Two causes, both mended without fitting anything:

- Every soil was bone dry. `sse.blast.damp_grip` adds the pull of the liquid between the grains (suction stress, Lu and
  Likos 2006), for a loam that has drained (Saxton and Rawls 2006), times how damp the year leaves the place: the share of
  what could dry up that does. It takes any world's own liquid. At its dampest it is 13 kPa for water.
- The ground pushing back harder with depth lacked Vesic's shape factor for a round foot, 1 + tan of the resting slope, so
  it was 1.7 times too soft on every world. The Moon still bears what Surveyor 3 measured, and Apollo 12's feet still fit.

The rain is the place's own (RN1), so a desert on a rainy band stays loose. The same ship now leaves 10 cm on rained-on
land, and 0.73 m in a desert, which is what dry
sand gives: the ground there is drawn dry and stays so. Damp ground also stands up to a jet better, so its pits are smaller.

## Left out

- A scar where a ship takes off: leaving open ground only resets the screen here. The sums already take moments going
  up, and the hops between bases will use them (LB2).
- Dust seen by players, and marks that were not kept: players see only marks that are kept.

## Fudges

Nine rows, `docs/fudges/0140-surfaces-a-fudge-register/LB1-*.md`.
