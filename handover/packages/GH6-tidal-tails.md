# GH6: tails and bridges of colliding galaxies

Built 24 Dec 2026, thread "Build tidal tails for colliding galaxies". Kernel only, no core golden moves. The picture is the
render engine's.

## The rule (`crates/sse-cosmos/src/tails.rs`)
Toomre and Toomre 1972: tails and bridges are orbits. A disc is a sheet of rings and spokes. Each corner is one test body in the
pull of both galaxies, as a satellite already is (`infall`), and the stars and gas between four corners stay between them. The
corners do not pull on each other, so this is no particle simulation. It is not D'Onghia et al. 2010's kick formula either:
that holds for one wide pass, and most tails here come from a second or third one.

- Which companions: at least 0.03 of the host as they fell in, and at a pass a tenth of the host's mass inside their distance.
- Both discs are followed. The arriving one leans by a keyed draw (`cosmos.galaxy.infall_spin.v1`), any way as likely.
- A sheet starts 100 million years before the pass, flat in its disc, with the spokes set back so that they stand straight at
  the pass. If a pass throws out less than 0.005 of the disc's stars it is passed over for the next one.
- It ends when a fifth of the thrown stars are in cells longer than half the tail (they no longer say where the stars are), or
  1.5 Gyr after the last pass. A later pass may start a new one. The host has one sheet at a time, the strongest.

## What a picture reads
- `galaxy_tails {address, over_msun?, edits?}`: each meeting's passes and discs. Every corner has its **own** dates (as few rows
  as keep it within 0.3 kpc of its path, cubic between), so it is about 0.5 MB a galaxy, 2 MB at most in 44.
- `shares` for an arriving galaxy: how much of its body and of its strands (`galaxy_motion`) is still to be drawn, and what to
  take off the host once merged. With the sheet's own stars they add up to one at every date (tested).
- After `to_s` the stars are where the kernel's own count has them: on the strands listed, or in the host.
- `galaxy_aftermath`: `tails` in the form of `torn`, kind `tail` or `bridge`, `from` the companion or `host`; label `tails`. Only
  companions whose last pass was in the past 1.5 Gyr are followed for it.

## Checks (nothing was tuned to them)
- Forward passes throw out more than backward ones; a wide backward pass throws out nothing. A plunging pass throws out about
  as much either way.
- Four galaxies with late, heavy meetings: longest tails 30 to 90 kpc, lasting 0.5 to 1.7 Gyr. The Antennae, the Mice and
  NGC 7252 have 50 to 100 kpc (D'Onghia et al. 2010, after Hibbard and Mihos 1995).
- Settings are the pack key `galaxy_tails` (floor base-cosmology), read through the settings door.
- Half the step moves nine corners in ten by under 0.01 kpc a quarter of a Gyr on.
- Of 34 companions with over 10^8 solar masses of stars that merged in the last 5 Gyr, 20 threw over 10^8 solar masses of
  tails out of one disc or both.
- 2 of 44 galaxies above 5 x 10^11 solar masses show tails today; nearly all had some once.

First passes here are mostly wide (30 to 90 kpc against discs of 1 to 3 kpc scale), so the first pass seldom makes a tail and
the merger usually does.

## Good examples
`u:h2/cell:-1.0.0/halo:0` with `prog:m1`: near equal, forward, both discs, passes at 8.15 and 8.88 Gyr, best from 8.95 to 9.5.
Showing tails today: `u:h2/cell:0.1.0/halo:2`.

## Left out
- Taking the thrown stars out of the host's own count (moves the core golden).
- Fudge: GH6-tidal-tails.

# GH6, second part: tidal dwarfs

Built 24 Dec 2026, same thread. Kernel only, no core golden moves.

## The rule (`crates/sse-cosmos/src/tail_dwarfs.rs`)
Every 20 million years of a sheet, around each thrown cell outside both discs, the most gas that holds together is found:
- its own stirring (11 km/s), its turning and its spreading must be under what the pull of all in it, stars too, can hold;
- that pull must beat, at its edge, how the two galaxies' pulls change across it, dark matter and all;
- if so for one free fall, it is a dwarf. It keeps the old stars that move slowly enough past it.
From then on it follows the same pulls as the sheet's corners, past the sheet's end, until one of the galaxies pulls it apart
or to now. No gate asks for forward passes, gas-rich discs or near-equal pairs.

First tries that were wrong: the Hill radius took the galaxies as points and asked three times the pull (Duc et al. 2004 say
the dark halo's reach is what lets dwarfs form); all motion counted, also gas running into gas; the tail's stars did not pull.

## Checks (nothing was tuned to them)
- Discs like Bournaud and Duc 2006's (2 x 10^11 solar masses of stars, a tenth as much gas) on 14 of our companions' orbits:
  34 dwarfs forward, 12 of them lasting over a billion years, 0.9 a disc; backward 38 and none. Theirs: 3.2 a disc, a quarter
  lasting; 1.3 a disc on forward passes near its plane; none backward.
- Our own galaxies hold less gas than theirs: of 150 above 5 x 10^11 solar masses, 125 dwarfs formed and 14 lasted, in 10
  galaxies. With three times the gas there are many more, so the count follows the galaxies' gas.
- A lasting one here lives to today: slow mass loss and drag are left out (theirs thin out with a life of 2.5 Gyr).

## What a picture reads
Each disc of `galaxy_tails` has `dwarfs`: dates, gas and old stars as it forms, its reach, how fast its gas is used up, the
shares of the sheet's cells it takes, and its own dated path (`TidalDwarf` in `packages/ui-contract/src/galaxy.ts`).

## Good example
In a tail today: `u:a1/cell:-1.0.0/halo:2`, companion `prog:m2`, forward, born at 13.57 Gyr, 34 kpc out. (Gone since GH2b moved the orbits. Whole today: `u:a1/cell:-1.0.0/halo:0`, companion `prog:m1`, born at 3.48 Gyr.)

## Left out
- Dwarfs on far galaxies' marks, and in the list of a galaxy's satellites.
- Their gas and stars stay in the host's count, as the tails' do.
- Fudge: GH6-tidal-dwarfs.
