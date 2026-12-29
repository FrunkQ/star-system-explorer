# HP2: a booster comes home to the tower's arms

Asked for by the coordinator on 28 Dec 2026, on top of HP1, for Starship's Flight 16 (21 December 2026), where both stages
came home. It is the same hop, started in the air.

## What was built

- **Lots of engines to land on** (`Hopper.land`): each lot slows it to its own `to_m_s`, the last sets it down. With
  `least_thrust`, no engine is held lower than it can be: some of the lot are shut in place of that.
- **It falls as long as it can.** A stage with lots lets the air slow it first, and lights at the last height that leaves
  room for the stop. A hop on the lander's own engine is flown as before.
- **Arms in place of the ground** (`Over.arms`: the rails' height, the craft's fittings' height, how far along it may hang).
  The answer is `caught` or `missed-the-arms`, and nothing is said of the ground under it.
- **A start in the air** may wait before it lights (`wait_s`), and may burn below level while it still climbs.
- **`fill` from a start in the air** says how much must still be aboard as it is let go: what a stage's `keep_kg` should be.
- **`plan_hop`** takes `land`, `least_thrust` and `arms`, and gives the flight log's `hop` piece for a start in the air too.
- **The steps near the ground** (`Hop.close`, inside the kernel only) for the landing blast's marks.

## Flight 16's booster

Masses, engines and pushes are published (`tests/launch/starship-flight-16.json` says where each is from). How it meets the
air, how hard it may be pushed and when it goes to 3 engines are ours. The times to compare with are the ones SpaceX
published before the launch, not measured ones. Nothing is fitted.

| Seconds from launch | SpaceX's plan | Ours |
|---|---|---|
| Let go | 140 | 126 |
| Burn back lasts | 37 | 46 |
| Landing burn lasts | 25 | 18 |
| Caught | 389 | 454 |

Ours is home 65 s late because it goes the way that burns least, up to 133 km; how high the real one went is not published.
Let go with 420 t aboard, it lands with 59 t; it says 347 t would do, with a tenth of that left. Its braking peaks at 6.8 g,
air and engines together, over the 5 g its engines are held to: the answer says so as a danger.

### On the plan's own times

Asked for by the thread that keeps Flight 16's log. `start.takes_s` says how long the flight is to take, and the slope that
takes that long is flown in place of the one that burns least. Where none does, the answer is `short` and says the time.

Let go at 140 s in place of 126 s: to burn that long and keep 420 t, the climb runs its 33 engines at 90% of their published
push. That share is worked out from the published time; it is not published itself.

| Seconds from launch | SpaceX's plan | Ours, asked to be home at 389 |
|---|---|---|
| Burn back lasts | 37 | 47 |
| Landing burn lasts | 25 | 16 |
| Caught | 389 | 389 (asked for) |

It can be flown: 12 degrees below level, up to 96 km, and 61 t left of 420 t. That is 8 t more burned than by the way that
burns least from there, which takes 74 s longer. It brakes at 5.1 g at the hardest. The burns' lengths are not given to it,
and differ by about 10 s each: 420 t kept is our choice, and how high it was let go is ours too.

## Not built

- The ship's own way down from orbit to the arms: that is a landing, not a hop.
- Arms that swing by the clock; the tower has them (`moves.catch`), and nothing plays them yet.
- A screen for it: the Hop panel is for landed ships.
