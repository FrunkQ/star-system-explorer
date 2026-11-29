# Shadows on climate: scope (track SH)

Alex, 28 Nov 2026: "Would we lose heat on planets with continuous eclipses? Is it ever factored in. Particularly relevant in the shadow of a ringworld, etc. how hard. Seems like another physics chain that will barely make a difference most of the time." Then: "Yeah scope and create. It will kinda bring weird seasons on ringed worlds."

## What was there
Nothing. The climate's sunlight (`ebm::insolation` with the star's flux at the orbit, CS1) was the light at the top of the air with nothing in the way. The eclipses the app draws (EC1, RW17) are placed from the same orbits but never reached the climate.

## The answer, in numbers (SH1, base-sol, 28 Nov 2026; figures to check at source after 1 Dec)
| World | What is in the way | Year's starlight lost |
|---|---|---|
| Io | Jupiter's shadow, every orbit | 5.3 % (eclipse about 2 h 15 min of 42.5 h) |
| Callisto | Jupiter's shadow, only in the years round Jupiter's equinoxes | 0.2 to 0.8 % |
| Saturn | its rings, on the winter hemisphere | about 11 % of the planet's light; 20 % of the year's light at 15° latitude; poles none |
| Earth | the Moon's shadow | under 0.01 % |

So Alex's guess holds for planets (a moon barely dims its planet) and fails twice: inner moons of giants sit in shadow a twentieth of the time, and dense rings give the strange seasons he expected (the shadow sweeps from the equator to about 50° through each winter).

## The mechanism (one, general)
`crates/sse-climate/src/shade.rs`. The climate's conditions carry a `shade`: the bodies and rings between the world and its star.
1. **A body in the way**: a sphere on an orbit relative to the world (its planet, or its own moon). Over one turn the share of the world's disc it covers, seen from the star, is `sse.shade.disc_overlap`, summed over the stretch of orbit where the discs meet; the star's height above that orbit's plane comes from the planet's tilt and the season, so eclipse seasons come out by themselves. Spread evenly over latitude.
2. **A ring round the world**: in the world's equator. A ray from the winter hemisphere to the star crosses the ring plane; inside a ring, the light is dimmed by `sse.shade.ring_slant`, exp(-tau / sin B). Summed hour by hour through the day, so the shadow is a band that moves with the seasons.
3. Every climate path reads its sunlight through `shade::band_sunlight` (the seasonal cycle, land and sea, frost exchange, ice-age summer energy); the sunlight books (`Climate::sunlight`) gain `shaded_w_m2`; the climate's why names what is in the way and its share.
4. The kernel fills the shade from the facts (`adopt::shade_of`): a moon's planet, a world's own moons, and ring records (`body.kind` ring with `ring.optical_depth`, as the start sheet's Sol door writes them).

## Megastructures (a ringworld's shadow squares)
They are a body of the first kind once they exist: an object with a size and an orbit between the world and its star. A shadow-square ring is many panels on an orbit inside the world's: the share is their covered fraction of the sky band times the time each blocks, which the same disc-overlap sum gives per panel (or a band form of it for many). What it needs first: megastructures as kernel objects with size, orbit and opacity (no such object exists yet). Then one more occulter kind in `shade.rs` (a band of panels, or a sheet on a circular orbit) and one row in `shade_of`. The climate side does not change. A sunshade at L1 is the same thing with one panel.

## Packages
- **SH1** (built, this PR): the two blocks, the mechanism, the kernel filling it, Io, Callisto, Saturn and Earth checks.
- **SH1b**: a moon's orbit plane from its planet's Laplace plane (fudge SH-moon-plane): needs J2 on record or from flattening and spin.
- **SH2**: ringshine, the light rings scatter and glow onto their world (fudge SH-ringshine).
- **SH3**: planetshine onto moons, the planet's reflected light and heat (fudge SH-planetshine); gives back about a third of what Io's eclipses take.
- **SH4**: rings from formation (generated ringed worlds): the formation ring cloud's optical depth from `ring_structure`, written as ring facts.
- **SH5**: megastructure occulters, after megastructures exist as objects.
- **SH6** (screen): the Heat view and the climate panel say what shades the world and show the ring shadow's band through the year.
