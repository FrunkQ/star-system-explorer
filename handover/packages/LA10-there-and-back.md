# LA10: there and back in one sum, runways, and lights lit in time

Asked for by the plan for ships' orders, which Alex approved on 1 January 2027: "one sum for the whole visit, down with
its cargo and back up again, and a check that a runway is long and strong enough".

## One sum for a visit

`plan_visit` (`crates/sse-kernel/src/visit.rs`) takes a craft, a place, what it has aboard, its cargo down and up, and
what it is given on the ground. It flies nothing itself: it asks `plan_descent`, then `plan_ascent` on what is left. It
answers `can` (yes, no, unknown), `words`, and the fuel at each step.

- The craft goes up on the engines that hold it up as it sets down. A belly lander with main engines too may do a little
  better on those once it is up; that is not counted.
- Where part of the craft stays behind (a lunar module), `up` says what goes up.
- Where it cannot get back on what it has, `needs_kg` is what to put in. The climb on full tanks gives the share burned;
  the speed a trial stops short by gives the next. The load is flown before it is told.
- Cargo is taken to sit at the middle of the craft.
- Not known yet: taking off along a runway and climbing on wings.

| Craft | Place | Answer |
|---|---|---|
| Turnstone, 1 t down and 0.5 t up | the Moon | yes, 0.5 t of fuel to spare |
| Fulmar | the Moon | lands with 6.1 t left, needs about 2 t more to come back |
| Kittiwake | the Moon, Mars, Titan | yes |
| Starship V3, landing as its maker has it | Mars | lands with 32 t left, needs a part load put in there |
| Soyuz, Dragonfly, a rover | | no, and why |

It takes about 1 to 3 s native, longer out of air as deep as Titan's (15 to 30 s): keep the answer, do not ask at
every tick.

## Runways

A deck may have `length_m`; `radius_m` is then half its width. What rolls to a stop must do it in that length, and the
strength check is the pad's. A strip laid on open ground was already judged along its roll (LA3).

## Lit in time

The visits showed a fault in the way down. Where the air has slowed a ship to a steady fall, its engines light at the
last moment that can stop it. What it falls while the guidance takes hold was counted only for a ship that steers. A
light ship with strong engines stops in a second or two, so it was still falling fast at the ground: a Kittiwake with 8 t
aboard met Earth at 11 to 23 m/s and Titan at up to 5. Now that fall is counted wherever the air or a parachute brings a
ship straight down: about 2 m/s. `tests/golden/nav.json` changed for that one reason: the stock Mars lander lights a
little sooner, burns 132 kg in place of 121 and touches at 2.5 m/s in place of 2.7.

## Checks

`visit_tests.rs`: cargo costs fuel both ways and nothing comes from nowhere; what it is told to put in takes it back and
85% of it does not; each no says why; a short runway is refused and a long one is not; a light ship lights in time.
