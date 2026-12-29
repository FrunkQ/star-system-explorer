# RB6f: a made giant's gas counted once

Found by the air and seas thread, 28 December 2026: with the soot change in, `sse-time`'s
`secular_change_never_makes_orbits_cross` failed for sunlike 75 (a swing of 0.066 au against a gap of 0.060).

## Cause

`planet_spec` (`crates/sse-time/src/generated.rs`) took `WorldStart::mass_earth`, which holds a giant's gas already
(`early_life` gives solids and gas together), and added the gas again. The giant at 5.29 au aged at 2,954 Earth masses, not
1,491.8. The kernel writes the same number as a made world's `body.mass`, so cards showed it too.

Formation had judged the pair with the right mass (a swing of 0.0525 au). With the gas counted once the ageing engine finds
0.0525 as well. Ruled out on the way: the mass a giant gives its moons (one part in 10,000; a whole hundredth moves the
swing by under 2 per cent) and the number of settling passes (12 to 384 give the same). Soot only moved this one system
close enough to the edge to show the fault.

## Check

`generated_tests::a_world_ages_at_the_mass_it_formed_with`: every world of 100 made systems is handed on at the mass in
formation's own `body.mass`. Red without the fix (sunlike 6: 2.21e28 kg for 1.11e28).

## Golden answers

`areas/small-bodies.jsonl` line 16, by its record hash: a made system with a giant. No line of `contract.jsonl`.
