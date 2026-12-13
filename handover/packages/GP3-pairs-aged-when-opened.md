# GP3: a formed multiple's stars aged together when it is opened (13 Dec 2026)

Track GP (status `handover/status/star-pairs-general.md`), step 3 of the four Alex said yes to on 13 Dec 2026.

## What was there
The pair stepper (`sse-time/src/pair.rs`, track BX) could age any nested pair: mass transfer, common envelopes,
mergers and kicks. Only the `age_pair`, `pair_flow` and `read_novae` ops called it, each with the Rust defaults of
`PairSettings` and `BinaryRules`. A formed system was written star by star from each star's lone life line, and
every companion stayed on the orbit it was born on.

## What changed
- `TimeSettings` gains `pairs` (`PairSettings`) and `pair_rules` (`BinaryRules`), and the base-time pack carries
  both with their sources. The lone kick fields `kick_sigma_kms` and `kick_reference_msun` move into `pairs`, so
  there is one kick. The shipped values are still the Rust defaults, as with white dwarfs and neutron stars. Magnetic braking's strength and mass range stay out of the pack and use the stepper's defaults: in the pack, the matter audit counts them as typed copies until the sheet carries them. The ops
  and `long_life` now read the stack's values.
- `sse-time/src/aged_pairs.rs` `aged_stars` nests a formed system's stars as they were born, with each companion
  going round everything inside its orbit. It ages them to the system's age and returns each star now: its row, its
  orbit, whether it merged or was set loose, the gas it is giving, and its dated history (episodes by kind).
- `adopt.rs` `run_facts` writes a multiple's stars from that result. Adoption is both forming a system and opening
  a galaxy star (`from_star`), so the result is kept as the adopted facts. New facts: `star.initial_mass`,
  `star.lobe_fill`, `star.transfer_rate`, `star.merged`, `star.unbound`, `star.pair_history`,
  `system.pairs_unaged`. `system.pairs_unaged` says why, when the stepper refuses, instead of hiding it. Without
  time settings in the stack the stars are written as before. Unvisited map dots are still drawn from the galaxy
  fill.
- Worlds are not handed to the stepper yet (fudge F-GP4).

## Gaia scoreboard (logged, never a gate)
`sse-cosmos` `black_hole_partners_probe` with `SSE_PROBE_OUT` writes the black-hole systems within 100 pc as born.
`sse-time` `gaia_black_hole_scoreboard` with `SSE_PROBE_IN` ages them and counts them as Gaia would see them.

Result on 13 Dec 2026, 947 systems:

| What the pair is now | Systems |
|---|---|
| Hydrogen-burning partner at 0.5 to 10 au, detached ("Gaia-like") | 2 (22 before ageing) |
| Hydrogen-burning partner on some other orbit | 11 |
| White dwarf partner | 90 |
| Neutron star partner | 31 |
| Black hole partner | 214 |
| Set loose by a kick | 289 |
| Merged | 189 |
| Born alone | 73 |

Gaia DR4 finds 26 dormant black holes over a few kiloparsecs, the nearest at 480 pc, so it expects well under one
within 100 pc.

The stepper refused 42 systems because a star was above the life line's 100 solar masses (the galaxy fill draws up
to 150). That is a known gap between the two ranges, not new.

## Tests
- `sse-time/src/aged_pairs_tests.rs`: a lone star is left alone; a wide pair lives as two lone stars on its birth
  orbit; a close 12 + 8 solar-mass pair has a shared episode (transfer, common envelope or merger), ages the same way
  twice, and is not left as born.
- `sse-kernel/src/aged_pairs_tests.rs`: an adopted close pair writes `star.initial_mass` and a pair history, with
  the companion moved, merged or set loose. Seen red with the ageing switched off.
- Goldens: the time golden's manifest hash (the base-time pack changed); multiples' adopted facts in the core and
  area goldens.
