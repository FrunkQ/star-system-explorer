# RR2: formation faults the re-roll exposed (F4, F10)

7 Dec 2026, thread "Fix lost small bodies and giant counts". Branch `claude/project-thread-g27c5t`
(on top of `claude/project-thread-4rhxgj`), merged into the field draw PR so universes move once.
Sweep: project file `sse4/identity/reroll-signoffs.md`.

## F4: F and A stars had no more giants than the Sun

Two faults in `growth.rs`, both fixed at the cause (no new constant):

- A core still in the pebble flow whose dusty envelope reached its own mass (Lee and Chiang 2015's
  gas-to-core ratio at 1: crossover, Pollack et al. 1996) was held at gas = core every step and
  never ran away; only pebble-isolated cores could. Pebble isolation needs about 31 Earth masses
  at a Sun-like star's water line but about 77 at 1.6 solar masses and 126 at 2, so cores round
  F and A stars stalled. Now crossover starts runaway gas too.
- Pebble isolation compared the core's solid mass with Bitsch et al. 2018's isolation mass,
  which is the planet's whole mass (the envelope bends the gas too). It now uses the whole mass.

Result over six sets of 2,000 draws: Sun-like 0.21 to 0.23 giants within 10 AU, 1.6 solar masses
0.28 to 0.32, ratio 1.26 to 1.42 (was about 1.0). Johnson et al. 2010 give M^(1.0 +- 0.3), so 1.4 to
1.8 at 1.6 solar masses: the model now sits at the low edge. Still open, not tuned: M dwarfs come
out at about 0.12 of Sun-like (Johnson about 0.4), and hot giants at about 6 percent (observed
about 1). `population_of_10000_systems` now asks for at least 1.15 times (red without the fix:
0.2155 against 0.2155).

## F10: about half of Sun-like systems kept no small bodies

Growth left 10 to 70 percent of a disc's solids in its bands (planetesimals and dust no pebble
stream or embryo took) and nothing carried them on: the violent phase started its budget from
worlds and pebble rings only. Now growth hands the leftovers over per band (`Growth::leftover`)
and `upheave` places them by the disc's own profile. In a world's feeding zone (2 sqrt 3 Hill
radii, Gladman 1993) they are swept up if its Safronov number is below 1, or scattered by it like
any stirred belt above 1 (Oort cloud, scattered disc, bombardment, ejection). Between feeding
zones they become belts. The books close end to end (`the_bands_leftover_solids_carry_into_the_violent_phase`, absolute).

Result: 0 of 600 Sun-like systems keep no small-body cloud (was 472 of 1,000 at this keying);
primordial belt mass median about 18 Earth masses before the belts grind down (sse-small).
Oort clouds now come from any world that scatters (Uranus- and Neptune-like worlds too), so the
F5 population check counts scattering worlds, not giants. With no giant, a belt is named by the
water line: asteroid belt inside it, outer belt beyond.

Goldens moved on purpose: `formation-growth`, `formation-upheaval`, `formation-leftovers`,
`formation-pipeline`, and everything downstream of formation.

## Knock-on handed on (not fixed here)

`sse-time` `secular_change_keeps_worlds_in_range` now fails on generated Sun-like system 10: a flat
system (every tilt under 5 degrees) whose 0.008 Earth-mass inner world at 0.156 AU is pumped to
e 0.69 and tilt 180 (the `asin` clamp in `secular.rs` `advance`). It passes on the base branch only
because its twelve systems happen to avoid such a world. A time pipeline fault (T1b's
self-detuning does not hold a very light world near a secular resonance), reported to the
coordinator. Kernel `contract*`, `pair_flow_tests::a_white_dwarf_is_fed_through_a_hot_disc`,
`slot_tests::an_imported_system_is_given_a_drawn_star_of_home_at_adoption` and the sse-cosmos
failures already fail on the base branch; not blessed here.
