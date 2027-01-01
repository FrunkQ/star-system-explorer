# W-season: a world's weather keeps its real season

1 Jan 2027, thread "Build giant planets' great storms". Found while looking for Saturn's hexagon.

## The fault

The weather counted its years from day 0 of the app's clock, and day 0 is the start of the universe. So "northern spring is at day 0" meant nothing: every world sat at a fixed but arbitrary season. Dust storms, the winter polar vortex, sunlit hazes (Saturn's gold) and storm seasons all read it. The ground and the climate were right: they take the season from the orbit.

## The mend

One sum for both. The kernel asks the orbit for the phase from northern spring at the date (`orbits::year_mean_anomalies` and `ebm::year_phase_at`, as the ground does) and hands the weather the day that spring falls on: `Conditions::spring_day`. `rules::year_phase`, the dust storms' year and the polar vortex's year count from it.

- The field is never written out (`serde(skip)`), so no climate key and no stored climate moves. A climate runs from spring and has no date.
- With no date given there is no spring day, and every old answer keeps its bits.

## Checks

- `perihelion_tests::the_weathers_spring_falls_on_the_real_equinox`: Earth, Mars, Saturn and Titan against published equinoxes, at three dates over 27 years. Measured: Earth within 2.4 days, Mars within 0.7, Saturn within 131 and Titan within 120 (1.2% of their year).
- `perihelion_tests::earths_polar_vortex_keeps_to_the_winter_pole`: north in January, south in July, through the weather op.
- `rb6w_tests::a_spring_day_moves_the_seasons_and_no_key`.
- The station check (`ocean_cover_tests`) works from northern spring with no date, so it cannot move.

## Left

The phase comes from the orbit as it is pulled about at the date, against a perihelion held still. For Saturn that is out by up to 4 degrees of season. The ground reads the same sum, so mending it moves stored ground answers: a package of its own.
- Mended after the first CI run: the date was turned into a decimal number of seconds, which the ledger of dates (`sse-core/tests/float_dates.rs`) refuses. `clock::weather_day` counts whole days as integers, then adds the part of a day.
