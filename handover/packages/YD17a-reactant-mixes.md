# YD17a: one table of reactant mixes, and engines judged against it

Thread "Build reactant mixes for fuels", 9 Dec 2026. Parts yard design (`sse4/designs/SSE4-parts-yard-design.md` in
project files; the repo copy rides with PR 1097) sections 19 and 13B, answers 27 to 29 accepted by Alex 9 Dec 00:10.
Widened the same night (Alex 00:31): every historic propellant and odd hypergolic, worked-out future sources (black
holes, the Atomic Rockets drives).

## What was wrong (main 773c1626)

- **Fuels lived in three places.** Four `fuel-<id>` mixtures on the data sheet (tank make-up only, no energy), a
  `reactions` table of four fusion rows (energy only), and typed energies in base-tech. Antimatter, an SSE3 default
  fuel, had no row at all.
- **Engines were assumed perfect.** `EngineDef.efficiency` None was taken as 1 in the power ledger, so a chemical
  engine's fuel carried exactly its jet power and its losses were never shown.
- **A part's `fuels` was a list of substances** the broker matched against the four recipes by set equality.

## What it does now

- **One `mixes` table on the sheet** (`packs/base-reference`, built from `scripts/mix_rows.py`; the `reactions` table and
  the `fuel-` mixtures are gone). 57 rows (58 from 9 Dec, with `proton-lithium-6`). Each names its reactants and products by pointing at sheet rows
  (substance, isotope, element, mixture; `anti:<id>` for the antimatter twin; `neutron`); nothing is copied. Kind
  (chemical, fission, fusion, decay, annihilation, reaction-mass, metastable, fictional), how it is stored (apart:
  one line per reactant; together: one), where it can be had (SSE3's three words), an optional usual ratio, products
  recorded for 4.1's pollution. sse-reference `mixes.rs` checks every row loads: names resolve, elements and charge
  balance (chemistry), nucleons and charge balance (nuclear), every figure the blocks read is present.
- **Blocks, family `sse.mix`** (`packs/base-physics/formulas/mix.json`, editable, cited): `reaction_heat` (Hess's law),
  `mass_energy` (m c^2), `specific_energy`, `ideal_exhaust` (v = c sqrt(x(2 - x)), x = e/c^2: the mass that goes
  missing is energy, the rest is exhaust; c when all of it goes), `efficiency` ((gamma - 1)(c^2/e - 1); for x = 1 the
  momentum share, b).
- **The door** (`crates/sse-nav/src/mix.rs`): `ideal(id)` works any mix out through the blocks; `efficiency(engine)` is
  stated, or worked from the engine's exhaust speed and its mix, or from an electric engine's draw, or **unknown with a
  reason** (no mix; a reaction-mass mix; reaction mass carried besides the mix; energy from a beam or sunlight). Never 1.
  `stores(mix)` and `lines(mix, carries)` give tanks and propellant lines.
- **Engines name a mix**: `EngineDef` loses `fuels`, gains `mix` and `carries` (reaction mass besides the mix, as mix
  ids). Base-parts engine parts (`scripts/build-base-parts.py`, GCAT pairs mapped in `MIX_OF_FUELS`) and paper-spacecraft
  engines converted. The ui-contract `Part` has `mix` and `carries`. Ship and build `fuels` lists keep their ids: the old
  fuel ids are mix ids (hydrogen, hydrogen-oxygen, deuterium, helium-3, antimatter, water).
- **The power ledger**: a fuel engine with a stated efficiency is unchanged (its loss to its radiators); one worked from
  its mix shows its propellant carrying jet / efficiency and the shortfall going to a new **Exhaust** end (kind
  `spent`), not the radiators; an unknown efficiency is said in `why`. Electric engines: draw stated, or jet over a stated
  efficiency, or the jet power as the least it could draw (said).
- **Ship sums** read tanks from `mix::stores` (the `fuel-` lookup is gone). **The broker** fits engines whose mix the
  sheet can store in tanks (stored apart, every reactant with a density), so kerosene, methane and storable hypergolic
  engines now count, not just hydrogen and oxygen.

## Ship sums unchanged

The old fuel ids store exactly as before: hydrogen-oxygen at 1/7 and 6/7 by mass (the 6:1 usual ratio, fudge row
YD17a-usual-ratio), liquid hydrogen, deuterium and helium-3 at 1, antimatter unsized (test
`mix::tests::the_old_fuel_ids_store_as_they_did`). Ship sums area golden and core golden: see the PR.

## The mixes (ideal energy, ideal exhaust)

Chemical, worked by Hess's law with products as gases (lower heating value): hydrogen-oxygen 12.96 MJ/kg at 6:1
(5.09 km/s), methane-oxygen 10.03, kerosene-oxygen 9.83 (RP-1's heat of formation worked back from its net heating
value and the C11.8H23.0 surrogate), propane-oxygen 10.02, ethanol-oxygen 8.70, udmh-oxygen 9.58, hydrogen-fluorine
13.66, hydrazine-fluorine 10.59, hydrazine-clf3 5.96, hydrazine-nto 6.72, aerozine-nto 7.03, mmh-nto 7.13, udmh-nto
7.22, nitric-udmh 6.24, nitric-kerosene 6.09, peroxide-kerosene 6.65, pentaborane-oxygen 16.91, aluminium-oxygen 16.43,
hydrazine (to ammonia) 3.49, peroxide 1.59, nitrous-oxide 1.86, atomic-hydrogen 216.2 MJ/kg (20.8 km/s). Stated: solid
grains (PBAN 3.68, HTPB 4.16, floors from theoretical Isp), metallic hydrogen 216, metastable helium 477.8.

Nuclear, from the sheet's atomic masses: deuterium-tritium 3.37e14 J/kg, deuterium (both branches) 8.74e13,
deuterium-catalysed 3.45e14, deuterium-helium-3 3.52e14, helium-3 2.06e14, deuterium-lithium-6 2.69e14, proton-lithium-7
2.09e14, proton-boron 6.97e13, proton-proton 6.40e14 (stated: leptons are not sheet rows). Fission from each isotope's
cited energy per fission: uranium-235, nuclear-salt-water 8.31e13, plutonium-239, pulse-units 8.36e13. Decay:
plutonium-238 2.27e12, polonium-210 2.48e12, americium-241 2.26e12. Annihilation (all the mass, 8.99e16): antimatter,
black-hole (matter fed to a small black hole, Crane and Westmoreland 2009). Reaction mass (energy from elsewhere):
hydrogen, water, xenon, argon, krypton, iodine, methane, ammonia, carbon dioxide, carbon monoxide, nitrogen, lithium.
Fiction: exotic-matter.

## Drives the table can now feed (Atomic Rockets Engine List and the shipped packs)

Implied efficiency = quoted exhaust speed against the mix's ideal. None is above the ideal.

| Drive | Mix | Exhaust km/s | Ideal energy | Implied efficiency |
|---|---|---|---|---|
| Metallic hydrogen (Silvera and Cole 2010) | `metallic-hydrogen` | 16.7 | 216 MJ/kg | 0.646 |
| Hydrogen-fluorine | `hydrogen-fluorine` | 4.7 | 13.66 MJ/kg | 0.809 |
| SSME / RS-25 (vacuum) | `hydrogen-oxygen` | 4.44 | 12.96 MJ/kg | 0.761 |
| Methane-oxygen | `methane-oxygen` | 3.7 | 10.03 MJ/kg | 0.683 |
| RP-1-oxygen | `kerosene-oxygen` | 3.5 | 9.83 MJ/kg | 0.623 |
| MMH/NTO | `mmh-nto` | 3.296 | 7.13 MJ/kg | 0.762 |
| UDMH/NTO | `udmh-nto` | 3.267 | 7.22 MJ/kg | 0.739 |
| Aluminium-LOX | `aluminium-oxygen` | 2.649 to 2.8 | 16.43 MJ/kg | 0.21 to 0.24 |
| APCP solid | `solid-htpb` | 2.6 | 4.16 MJ/kg (floor) | 0.81 |
| Fission fragment rocket | `uranium-235` | 5,168 | 8.31e13 J/kg | 0.161 (pack states 0.115) |
| Sample ICF rocket, Cat-DD (Isp 270,000 s) | `deuterium-catalysed` | 2,648 | 3.45e14 J/kg | 0.0101 |
| D-He3 torch (Luke Campbell) | `deuterium-helium-3` | 7,600 | 3.52e14 J/kg | 0.082 |
| Longshot ICF | `deuterium-helium-3` | 10,003 | 3.52e14 J/kg | 0.142 |
| Antimatter beam core (pions) | `antimatter` | 100,000 | 8.99e16 J/kg | 0.334 (momentum share) |

Drives that heat reaction mass they carry give no implied efficiency from exhaust speed alone (they need the reactor
power): solid, liquid and gas core NTRs on hydrogen, methane, ammonia, water, carbon dioxide or CO and nitrogen
(`uranium-235` carrying those), nuclear light bulb, open-cycle gas core, Pewee, NERVA, SNRE, nuclear salt water
(`nuclear-salt-water` carrying `water`), Orion (`pulse-units`), the antimatter solid, gas and plasma cores (`antimatter`
carrying hydrogen or water), the fusion drives quoted with lithium or hydrogen propellant, Discovery II and HOPE
(`deuterium-helium-3` carrying `hydrogen`). Electric and beamed drives (ion, Hall, MPD, VASIMR, laser thermal, sails)
take their energy from a power source or a beam, not a mix.

Not yet mixes: americium-242m fission fragment (no isotope row), positron-electron annihilation as its own row (antimatter
covers its energy), antiproton-catalysed microfission as one row (ICAN-II and AIMStar name `uranium-235` and carry
`antimatter`), strontium-90 decay (beta: needs lepton rows). The Engine List's fusion, pulse and exotic pages could not
be fetched from here; the rows above come from its chemical, NTR and antimatter pages and the cited papers.

## Fusion and pulse pages read (9 Dec 2026, thread "Fetch Atomic Rockets and Cepheus pages")

Read through the browser in Alex's desktop app: `enginelist3.php` holds the Fusion and Pulse sections (the other two
lists only link to them). Every fuel the drives there name, against the table:

| Atomic Rockets fuel | Drives (examples) | Mix |
|---|---|---|
| Deuterium-Tritium | D-T Fusion, Gasdynamic Mirror, D-T Tokamak, VISTA | `deuterium-tritium` |
| Deuterium-Deuterium, D-D | D-D Fusion Inertial, Slough FDR, Fusion Orion | `deuterium` |
| Cat-DD | Sample ICF rocket (270,000 s, matches the row above) | `deuterium-catalysed` |
| Helium3-Deuterium, spin-polarised D-3He | He3-D Fusion, Discovery II, AV:T, AIM, mirror cell | `deuterium-helium-3` |
| Hydrogen-Boron | H-B Fusion, H-B cat inertial | `proton-boron` |
| Proton-Proton | IC-Fusion | `proton-proton` |
| **Hydrogen-Lithium6** | H-Li6 Fusor | **`proton-lithium-6`, new** (p + Li-6 to He-3 + He-4, 4.02 MeV, worked from the sheet's masses) |
| Fission: Uranium 235 | Fission Orion, ICAN-II | `uranium-235` (`pulse-units` for Orion) |
| Fission: Curium 245 | Project Orion (game table), Mini-Mag Orion, Z-pinch microfission | not yet: no curium-245 isotope row with a cited energy per fission |
| Fission: Lithium 6 | n-6Li microfission (n + Li-6 to T + He-4) | not yet: the neutron is made on board, and a mix cannot yet say a reactant is not stored |
| D-T fusion + Lithium 6 | HOPE Z-pinch | `deuterium-tritium` (the lithium liner is the engine's) |
| Positrons | Radioisotope positron propulsion | not yet (lepton rows), as above |

Figures that differ from the shipped Paper spacecraft pack, none changed (the pack follows the studies, which win):
- **HOPE MTF**: Atomic Rockets lists fuel D-D (deuterium inner liner, hydrogen outer liner), 70,485 s, 5,798 N,
  2.038 GW jet. The pack follows Adams et al. 2003 (AIAA 2003-4527, read in RK6): D-He3, 77,000 s, 2.071 GW. Atomic
  Rockets' table is probably from a companion HOPE paper (AIAA 2003-4526 or the TP); a second HOPE engine could be
  added from it once that paper is read.
- **Discovery II**: Atomic Rockets lists 18,000 N and 3.1 GW at 347,000 m/s; Williams et al. 2005 Table 2 gives
  27,801 N and 4.83 GW at the same exhaust speed (the pack's figures). Same exhaust speed, Isp and remass (hydrogen).
- **Orion 10 m**: Atomic Rockets' NASA 10-meter Orion gives 1,850 s (document) and 1,830 s (worked); the pack uses
  1,800 s, the low end of the GA reports' 1,800 to 2,500 s.
- The D-He3 torch's 7,600 km/s above (Luke Campbell) is lower than the Engine List's "He3-D Fusion" box, 7,840 km/s
  (implied efficiency 0.087 against 0.082). Both are within the ideal; only this log carries the figure.

**Credit (Alex 9 Dec 11:54, "use, credit and link to them")**: Atomic Rockets had not answered; we use it, credit it
and link to it. The sheet's source `chung-atomic-rockets` (cited by `proton-lithium-6`) names and links the Engine
List; the Paper spacecraft pack (0.1.1) carries a credit line linking to the site.

## Parts (after PR 1097)

`sse.part/1` loses `fuels` and gains `mix` and `carries` (entry ids; format cases in `tests/formats/sse.part-1.json`).
`check_part` takes the part's mix as the fuel the tech marks name (an advance's fuel first), and says in `unchecked`
when the sheet holds no such mix. Sol today's 465 launcher engines (`store-packs/sol-today/builds/rockets.json`) map
GCAT's labels through `mix_of_gcat` in `scripts/spaceflight/build_rockets.py`: LOX/LH2 `hydrogen-oxygen`; LOX/Kero
(RP-1, T-1, RJ-1, Jet A, Sintin) `kerosene-oxygen`; LOX/Methane (LNG) `methane-oxygen`; LOX/Propane `propane-oxygen`;
LOX/UDMH and LOX/Hydyne `udmh-oxygen`; N2O4 or MON-3 with UDMH (UH25) `udmh-nto`, AZ-50 `aerozine-nto`, MMH `mmh-nto`,
hydrazine `hydrazine-nto`; the nitric acids (NA, AK-27, IRFNA, RFNA, WFNA, WIFNA) with UDMH `nitric-udmh`, with kerosene
or turpentine `nitric-kerosene`; H2O2 with kerosene or polyethylene `peroxide-kerosene`; hydrazine `hydrazine`; N2 cold
gas `nitrogen`; PBAN `solid-pban`; HTPB, CTPB, PBAA, PB, PBHL, NEPE, polyurethane, Isolane, JPL 136 and "Solid" grains
`solid-htpb`. No mix yet (left in `to_read` with GCAT's words): BHT, HEF-20, LOX/paraffin, "RL Green Prop". Backfilling
the rest of the engine figures for the historic rocket pack is later work.

## Tests

`crates/sse-nav/src/mix_tests.rs` (D-T at 17.59 MeV, antimatter all its mass, hydrolox and kerosene from the tables,
RS-25 below ideal, faster-than-ideal above 1 not refused, nothing taken as 1, old fuel stores, lines, carried reaction
mass unknown), `power_tests.rs` (a rocket worked from its mix, an unknown efficiency said), sse-reference
`every_sse3_fuel_is_a_mix` and the mix checks. Fudge rows: `docs/fudges/0800-reactant-mixes-yd17a/`.
