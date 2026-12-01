# SH1: shadows of planets, moons and rings on the climate

Thread "Cool worlds that sit in shadow", 28 Nov 2026. Scope: `design/SSE4-shadows-on-climate.md`. Track status: `status/shade.md`.

## What changed
- Two cited blocks, `sse.shade.disc_overlap` (the lens two discs share, over the world's disc) and `sse.shade.ring_slant` (exp(-tau / |sin B|)), in `packs/base-physics/formulas/shade.json`, written by `scripts/build-shade-blocks.py` (checked in `scripts/check.sh`). Both declared as following any constants (pure geometry and extinction).
- `crates/sse-climate/src/shade.rs`: `Shade` on `Conditions` (bodies and rings in the way, and the year's kept share), `band_sunlight` (the one place every climate path now reads its sunlight: `ebm::cycle`, its land and sea twin, `exchange::cycle`, `forcing::summer_energy`), `year_kept`, and the why line. Quadrature steps are climate pack settings (`shade`). With nothing in the way the sunlight is bit for bit what it was.
- `Conditions::absorbed_w_m2` (and so the effective temperature and the longwave slope) takes the year's kept share; `Climate::sunlight` gains `shaded_w_m2` and its `arriving_w_m2` is net of it (`ui-contract` heat-flow type gains the optional field).
- `sse_surface::Body::shade`, copied into the conditions; the kernel fills it from the facts (`adopt::shade_of`): a moon's planet with the planet's tilt and the moon's inclination, a world's own moons, and ring records (`body.kind` ring with `ring.optical_depth`, as the start sheet's Sol door writes them; the kernel's own test loader writes no rings, so the kernel test adds the B ring as an edit).

## Evidence (checks guard ranges, not tuned values; figures unverified at source until 1 Dec)
- Io loses 5.3 % of its year's starlight (cylinder shadow asin(R_J / a) / pi = 5.30 %; its eclipse lasts about 2 h 15 min of 42.46 h), the same share at every latitude (`shade_tests.rs`, and through the kernel in `sol_tests::sol_moons_and_rings_shade_the_climate`).
- Callisto is eclipsed at Jupiter's equinoxes and not at its solstices; 0.2 to 0.8 % a year.
- Saturn's main rings take about 11 % of the planet's year's light, 20 % at 15° latitude, none at the poles; nothing at the equinox; the summer hemisphere sees the Sun clear; at the northern winter solstice some northern mid-latitude keeps under 30 % of its day's light.
- Earth: the Moon takes under 0.01 %.
- Red check: with `band_sunlight` forced to the unshaded light, 4 of the 5 shade tests fail (the fifth is the no-shade identity).

## Goldens
`tests/golden/contract.jsonl` unchanged: `shaded_w_m2` is left out when nothing is in the way, and the contract's worlds have nothing in the way. Two new reach lines (`tests/golden/reach/G/sse.shade.*.txt`), area-only.

## Left open (fudge rows SH-*)
SH-ringshine (rings' scattered and thermal light), SH-moon-plane (Laplace plane), SH-even (a moon's shadow spread over latitude; penumbra folded in), SH-planetshine (planet's light onto its moons).

## Speed
The first CI run timed out the landing run-through: Mars's surface survey went from 4.3 s to 41 s (release, native), because the ice-age summer energy summed the shade once per band for every spin sample. The shade is now summed once a step for all bands, and its factors are kept for the physics in force by everything they depend on (`shade::factors`); the survey takes 5.1 s.
