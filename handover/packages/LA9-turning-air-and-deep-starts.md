# LA9: air that turns, and climbs out of deep air

Asked for by "Fly ships down to floating fuel stations" (1 Jan 2027), which met both on Jupiter.

## The way down

A way in was flown through air that stood still. Jupiter's goes round at 12.6 km/s, so a ship from a low orbit meets it at about 29.5 km/s, not 42.
The climb had counted it from the start; now the way down does too.

- `World.spin_m_s` in `crates/sse-nav/src/descent.rs`: how fast the ground goes round along the way in. The kernel fills it in from the day the
  climate reads, for a way in heading east. Zero flies exactly as before.
- The speed asked for, and the one an orbit gives, is as seen from the stars. All that is flown, shown and felt after that is through the air:
  drag, heat, parachutes, wings and the touchdown.
- Block `sse.flight.turning_air`: the two pushes the turning adds. Only the turning along the way in counts; what would push the craft off its
  line, sideways, is left out.

| | Before | Now | Measured |
|---|---|---|---|
| Galileo probe at Jupiter, most g | 279 | 220 | 228 |
| Capsule on our Earth, most heat | 109 W/cm² | 93 W/cm² | |

The probe met the air at 47.4 km/s, 8.4 degrees below level; the air above the clouds is taken as 160 K. With no air at all, a stone falls in the
same time on a turning world as on a still one (test), which is what the block must give.

Recorded answers moved, all from this: every `plan_descent` on a world that turns (`contract.jsonl` line 172, `floating`, `flying`, `groundworks`).

## The climb

From 5 bar down in Jupiter with a push of 1.6 times its weight, every way up fell back: gravity had the ship on its side before it was out of the
thick air. Where nothing that tips over at once gets there, the search now looks at going straight up first, until the air is 1/e to 1/e^8 of what it
was at the start, and then leaning over as far as its body can bear the wind. It looks only if the propellant could reach an orbit's speed at all,
so a hopeless rocket costs no more than it did, and a climb that worked before is the same to the last bit.

| Start, push 1.6 times its weight | Before | Now |
|---|---|---|
| Jupiter, 5 bar | fell back | orbit, 35.6 km/s |
| Jupiter, 10 bar | fell back | orbit, 36.9 km/s |
| Saturn, 10 bar | fell back | orbit, 22.4 km/s |

At 3 times its weight Saturn's 10 bar works too (24.4 km/s).

## Strong ships in thick air

A ship with far more push than weight flew flat out through thick air and spent itself on drag. Now its engines ease off once the air holds it back
as hard as its own weight does (block `sse.launch.ease_off`, after Goddard's climb; it begins at 80% of that, `nav.ascent.ease_from` in the base-nav
pack). A rocket whose drag never comes near its weight, which is every historic one in the tests, flies as before to the last bit.

| A 111 t ship off Titan (83 t of propellant), push over weight | Before | Now |
|---|---|---|
| 1.6 | orbit, 50.5 t left | the same |
| 3 | orbit, 48.9 t left | orbit, 50.7 t left |
| 10 | fell short, 11.4 km/s lost to the air | orbit, 48.6 t left |

How far a real engine can be throttled is not counted.

Not done: a booster's hop and the quick skim check still meet still air in their last stretch; wings on a giant carry a few per cent less weight
than they are reckoned to; a start that gets there by tipping at once is not tried straight up, though that might save some propellant.
