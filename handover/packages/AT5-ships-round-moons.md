# AT5: ships in orbit round moons

29 Dec 2026, thread "Attach and detach ships on screen". Found by the thread "Make Apollo and historic craft look real".

**What was wrong.** A craft logged at a moon was drawn at the moon's planet, its card had no "See it in orbit", and it
read "in orbit around u:…/body:earth/body:moon". The flight figures (`NavSystem.bodies`) hold planets only, so
`Lenient` stood the planet in, and `ships_at` then left `near` out on purpose.

**What it does now.**
- `NavSystem.moons` (`sse_nav::Moons`) knows a system's moons at any depth. The kernel fills it (`orbits::MoonPlaces`)
  with the sums the chart places them by, so a craft is where the chart draws its moon, and with their mass and name.
- It is filled only for reading flight logs (`nav::flight_system`), never for a planner (`nav::nav_system`). Moons are
  not in `bodies`, and `Ephemeris::body` never answers for one; `Ephemeris::place` does.
- Used for a craft in orbit, landed, aloft or on a hop; the ends of a logged arc; what a craft is beside; letting go and
  meeting at a moon (its own pull); light delay and the range to a target; the gathered counts on the chart.
- "the Moon" for Earth's own; every other moon by its name.
- Secrets: one who does not know the moon is told of an orbit round its planet, an imported moon's too (its address does
  not name one). Published craft at a moon they do not know are neither told nor counted.

**Checked.** `moon_flight_tests.rs`: every moon of the imported Solar System at three dates against `orbits_at`, the
orbit's speed against the moon's own mass, the words, and a secret moon for two roles. `attach-ships.e2e.mjs`: a ship put
round the Moon from the form, its words and its button, and (True) going beside it. Before and after on the measured
Solar System (32 moons): six routes and a round trip byte for byte the same, about 30 ms each either way. `ships_at` with
30 ships, half round the Moon: about 25 ms before, 36 ms after.

**For All Mankind 0.1.3.** Its two straight crossings to Titan were aimed at Saturn's centre, where the chart used to put
craft at Titan. Aimed at Titan now (`build_timeline.py`); `the_timeline_flies` caught it. With 0.1.2 they jump the last
1.2 million km on arrival.

**Limits.**
- A voyage still can't be planned to a moon. A planned leg in a log that names one is flown to its planet, as before.
- A craft logged on an arc to a moon goes round the star between its ends, as every logged arc does.
- An address given to a craft made under an imported moon holds that moon's key, and players shown the craft get its
  address. Not new, and not shown on screen.
