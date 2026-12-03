# BX-reach item 4: pair ageing stopped at its step limit while feeding (1 Dec 2026)

Thread "Build white dwarfs and pulsars", from the brief in `handover/packages/BX-reach.md` (gap 4; thread "Find why no binary systems appear"). Fixes the cause; the 400000-step limit is unchanged.

## Cause

A 12 plus 1.2 solar mass pair at 3 au (`u:t/sys:7`, seed sse4) feeds its neutron star from the companion until the companion is a brown dwarf past the period bounce. The pair stepper limits each step to a share (`transfer_step`, 1 percent) of the donor's envelope, its mass over its core. A brown dwarf's "core" is its whole mass, so its envelope came out as nothing and was floored at 1e-6 solar masses: each step could give only 1e-8 solar masses, about 1000 years at 1e-11 solar masses a year. The feed then crept forward until the step limit stopped the line at 11961 Myr.

## Fix

`givable` in `crates/sse-time/src/pair.rs`: what a donor can give is its envelope over its core, or the whole of a brown dwarf (degenerate through and through). Used where the step's transfer is capped and where the next step is sized. The same pair now reaches 13700 Myr in 231 rows, its brown dwarf still giving slowly as gravitational waves shrink the orbit.

## Goldens and checks

No golden line moved (no area case had a brown dwarf donor past the bounce). New test `a_brown_dwarf_feed_runs_to_the_end_of_the_line` (seen red before the fix: the line stopped at 11961 Myr). All pair tests pass, the four ignored show-cases too.

## Not looked at

The related observation in the brief (low-mass companions of 12 to 15 solar mass stars merging or coming unbound) needs checking against population synthesis before it is called a fault.
