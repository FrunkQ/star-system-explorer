# Status: the star census, B2 to B6 (every kind of star)

Opened 29 Nov 2026 by the thread "Audit which systems are unfinished", on Alex's yes to question 8 of the systems
audit (12:49 UTC, decision row `decisions/0020-rulings-during-the-build/2026-11-29-audit-8-star-census.md`).
Design: `handover/design/SSE4-star-census.md` (19 Nov, Alex: every known star type, hypotheticals marked, each
appearing by itself when its conditions are met). B1 (one body) stays in `status/proven-core.md`.

Owner thread: **none yet for the census as a whole.** Until one is opened, each row below belongs to the thread
named in it, and that thread edits only its own row. A row with no owner is waiting for the coordinator to open one.
This file exists so the same work is not planned twice under two names: XO19 is B2's variables, and BX4 is B3's
nova and Type Ia events seen from the pair.

Only the owner thread (or the row's named thread) edits this file. Logs are in `handover/packages/`.

## Packages

| Package | What | State | Owner | Folds in |
|---|---|---|---|---|
| B1 one body | shared mass axis, self light by condition, light from several sources, multiples as nested pairs | in progress (B1a to B1d part 1 on main); kept in `status/proven-core.md` | Build SSE4 proven core | none |
| B2 evolved stars | horizontal branch, AGB and supergiants split; carbon and S stars; Wolf-Rayet; LBV; variables by instability strip (Cepheids, RR Lyrae, Miras, delta Scuti) | variables part started as XO19; the rest not started | XO19: "Build pulsating variable stars"; the rest none | XO19 (pulsating stars, `status/exotic-objects.md`); XO14 Wolf-Rayet winds waits on B2 |
| B3 remnants | white dwarf types and atmospheres (DA, DB, DQ, DZ, DC; ND1 for Orac's coloured white dwarf test), neutron star equation of state, pulsars, magnetars, black hole spin; supernova and nova events as dated happenings | **first** (audit question 8); not started | none yet | ND1 (`status/proven-core.md`, needs B3); BX4 novae and Type Ia (below); the flashes' one-off events |
| B4 binaries fed back | blue stragglers, cataclysmic variables, X-ray binaries, microquasars, Thorne-Zytkow objects, sdB stars, R CrB stars, all fed back into each star's life line | BX1 and BX3 on main; BX2 part 1 built, part 2 next (core lane); BX4 after BX2 | "Draw binary mass transfer and flares" (BX2 part 2, BX4) | BX track (`status/binaries.md`): the B4 objects are what BX1 to BX4 leave behind |
| B5 birth and the first stars | protostars, T Tauri and Herbig stars, Population III and very massive stars, dark stars, quasi-stars, supermassive stars | not started; after B3, with the G track's early universe | none yet | none |
| B6 deep time and exotics | black dwarfs, frozen stars, iron stars; an exotic equation of state pack (quark, boson, Planck stars), hypothetical and off by default | not started; last | none yet | white dwarf cooling (Mestel, fudge A=4) is already in the kernel and is B6's starting point |

## Order

B3 first, because three things wait on it: the white dwarf atmospheres of Orac's big test (ND1, design
`SSE4-new-physics-demo.md`), the supernova and nova events the flash layer shows, and the pulsars track XO
waits on. XO19 carries on in its own thread meanwhile. BX2 part 2 then BX4 keep the core lane as given. B2's
non-variable half, B5 and B6 follow.

## Next

- The coordinator opens a builder thread for B3 (Opus), which takes this file's ownership.
- XO19 and BX4 keep their rows in their own files; this file only points at them, so there is one row of truth each.
