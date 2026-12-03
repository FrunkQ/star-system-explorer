# Paper search order for the 1 Dec 2026 reset

Written 29 Nov 2026 on Alex's ask (thread "Order paper searches for the reset"): put the waiting Consensus
requests in order of importance so the limited allowance goes to what matters most. Every thread works from
this order. Any thread may update this file when it finishes or adds an item (it is a shared list, not a
track's status file); keep the order rule below.

## The rule

1. **Work in transit first.** Searches that unblock physics a thread is building now come first, spent as each
   thread reaches the step, not in one go on 1 Dec.
2. **Double-checking every reference is background.** The citation run-through (CR3 batches,
   `handover/citations/README.md`) uses what is left of the month's allowance **in the last days before the
   next reset**, not from 1 Dec. A month holds about 400 papers.
3. One search per question, a large page size rather than many narrow searches. Books, reports, DOIs and
   arXiv papers go by the free routes in the citations README ("The papers Consensus cannot check"), never
   Consensus.
4. Score every check onto `handover/citations/papers/` (`scripts/citations.py --score`) so the run-through
   never searches the same paper twice.

## The order

| # | What to search | Unblocks | Track (owner) |
|---|---|---|---|
| 1 | Heat inside worlds: the HF4b0 sheet rows and HF7-0b numbers (dry peridotite solidus, Hirschmann 2000; liquidus, Katz 2003 and Andrault 2011; melt weakening, Mei 2002; permeability, Miller 2014; water partition, trapped share and solubility; Io's k2, Park 2024, and heat, Lainey 2017). Also what sets the field guards for Venus, Mars and Earth's inner core. Sources: `packages/HF4b0.md`, `packages/HF7-0b.md`, melt-and-heat design section 15 | HF4b.2 plus HF7.1 (parked in project files `sse4/patches/hf71/`), then HF2 and HF4c: Io, Mars's field, surface looks, life's vents. Audit item 4 | heat flow (HF); melt and heat |
| 2 | Oxygen history: hydrogen escape rate through time, pyrite burial, and the numbers L2-feed left unread (`packages/L2-feed-plan.md`); then the four oxygen thresholds | F2, F3 and L2-feed, so Earth's oxygen stops arriving 2 Gyr early (fudge F1); every Earth life date. Audit item 5 | life's energy (LE) |
| 3 | Long-period Cepheids: the period-luminosity relation at long periods (slope, any break) and the mass-luminosity law, to find why they come out 0.9 magnitude too bright | XO19 pulsating variables, then the flashes layer's repeating light curves | pulsating variable stars (XO19) |
| 4 | Stellar remnants: initial to final mass for white dwarfs, white dwarf cooling (the HPT00 A = 4 fudge in `packages/CITE.md`), neutron star and black hole birth masses, and GE1's "from memory" figures (`packages/GE1-late-stellar-evolution.md`) | The new remnants thread; white dwarf cooling; the coloured white dwarf test for Orac | exotic objects / stellar classes |
| 5 | Recurrent novae and accretors: BX4's values (fudge row in `docs/fudges/0300-.../sse-time-pair-rs-accretors-bx4-novae-and-x-rays.md`) and BX2 part 2 | BX4 (holds the core lane after BX2 part 2), then recurrent novae on the flash layer | binaries (flares thread) |
| 6 | Tides: the k2/Q table (Earth, giants, moons) and the hand checks in the tidal-orbits design section 12 | HF6.1 to HF6.5; HF6.5 "planets in step" waits on this | tidal orbits |
| 7 | Conserved chain check set (`design/SSE4-conserved-chain-checks.md`, CC2) and one IMF for CC3 | CC3 | conserved chain (CC) |
| 8 | The 44 unchecked tier 1 and 2 papers (from memory, or behind golden numbers): run them first in the CR3 round | Confidence in golden-hash numbers | citations (CR) |
| 9 | Smaller lone figures: star classes scales (`packages/STC1-star-classes.md`), light stand-ins (`packages/SG6.md`), GRB jet angle (`packages/TF1.md`, Frail 2001), quasar edge and Eddington rows (`packages/XO2-XO3.md`), comet tails (`packages/SB3b.md`, `SB4b.md`), Mimas 2:1 with J2 (`packages/VP-R3b.md`), stray numbers (`packages/SN-stray-numbers.md`) | Turns "unverified" marks into checked ones; nothing blocked | each package's track |
| 10 | Background: the rest of the run-through, 922 tier 3 then 619 tier 4 papers (CR3 batches from batch 10), plus presentation-only sources such as Hovenier 1974 and Max and Becker 1995 | Every reference double-checked | citations (CR), in the last days before each reset |

Counts are from `handover/citations/papers/` on 29 Nov 2026.

Added 1 Dec 2026 (thread "Design dirty ice and coloured frosts"): the dirty ice design
(`design/SSE4-dirty-ice-and-coloured-frosts-design.md`, package PQ10) used six searches, abstracts only. What is
left is the optical and yield tables behind its section 6 rows (frost ices, irradiated salts, dark infall, dark
carbon, radiation yields). They are work in transit under rule 1 for whichever of PQ10a to PQ10c is building, free
routes first, and sit with item 9 until then.

Added 1 Dec 2026 (thread "Design plasma radiation onto moons"): the plasma proposal
(`design/SSE4-magnetospheric-plasma-design.md`, packages PL0 to PL3) used three searches and two full texts
(Bagenal and Delamere 2011; Cooper and others 2001 to its Table II). What is left for PL0 and PL2: the tables of
the Saturn papers (Paranicas 2008, 2011, 2014; Cooper 2010; Sergis 2010), a charge exchange cross-section, and a
paper for Earth's ring current energy. Work in transit under rule 1, free routes first.
