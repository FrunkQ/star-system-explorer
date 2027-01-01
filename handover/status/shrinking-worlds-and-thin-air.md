# Status: Shrinking worlds, thin air made from the ground, small magnetic bubbles (track TX)

Owner thread: "Design Mercury's scarps and exosphere generally" (Fable, design only, opened 1 Dec 2026). Design: `handover/design/SSE4-shrinking-worlds-and-thin-air-design.md`.

Only the owner thread edits this file. Index and standing rules: `handover/START-HERE.md`.

**ACCEPTED by Alex, 1 Dec 2026 10:22 UTC** ("yes to all... the tornados you can miss"; rulings in the design's section 11A and `handover/decisions/`). The flux ropes (TX7) are dropped. Nothing is built, and nothing starts until its "needs" are on main.

The one idea: three general mechanisms, switched by a world's physical state and never by its name. A: a world changes size as its inside cools, freezes or melts, and its shell faults to fit (scarps when shrinking, rifts when swelling). B: any surface open to space makes its own thin air, each gas worked out alone as supply times lifetime, running on into rock-vapour air on lava worlds. C: a small magnetic bubble under a strong wind is pushed to the ground, and its particle rain lands on rock (an X-ray aurora) where there is no air.

Ruled: thin air (B) is Orac's second test, the "paper never built by hand", with sodium built by us as the worked example; nothing is built until the heat track's parked work (HF4b.2, HF7.1), ER3 and the table block land.

| Package | State |
|---|---|
| TX0 read the sources, data sheet rows | done in its PR (the TX3 builder, 1 Dec 2026). 28 of the design's 29 sources read through Consensus and scored confirmed on the citations list (Rider-Stokes et al. 2025 not found there, left for the picture track). Sheet rows (`scripts/shrink_rows.py`): liquid iron expansivity (Kamiya et al. 2021), the inner core freezing density step (PREM via Cao and Romanowicz 2004), thrust fault displacement-to-length ratio (Watters et al. 2000) and dip (Broquet and Andrews-Hanna 2026), sodium's photon- and electron-stimulated desorption cross-sections (Yakshinskiy and Madey 2000) and binding energy in feldspar (Killen et al. 2022). Ionisation rates for 17 elements, quiet and active Sun, from Huebner and Mukherjee 2015 Table 1 (`scripts/photo_rows.py`, added after Alex uploaded the paper). Still owed: sputter yields per mineral (tables, for the table block). Two notes for TX4 from the reading: electron-stimulated desorption is negligible at Mercury (Killen et al. 2025), and Earth's Dungey cycle is several hours, not the design's "about an hour" (Slavin et al. 2021) |
| TX1 radius history, TX2 shell strain ledger and faults (replaces the S6 scarp rule) | part built, 1 January 2027. TX2a: ice pulled apart as an ocean under it freezes breaks into great cliffs, on any world (Miranda 10 km), log `handover/packages/TX2a-fault-cliffs.md`. TX2b: craters made in ice, log `handover/packages/TX2b-ice-craters.md`. TX2c: how lumpy a small world is, from its size, weight and strength, log `handover/packages/TX2c-small-world-lumps.md`. Still to do: ice that is squeezed (Titan) and rock that shrinks (Mercury), with thrust faults, which then replace the S6 scarp rule |
| TX3 system dust fact (meteoroid flux by distance) | built, PR 871 (package log `handover/packages/TX3-system-dust.md`): `resolved_system.dust` and each world's `body.meteoroid_mass_flux` and `body.meteoroid_speed`; Earth's infall 36.5 t/day against 43 ± 14 measured |
| TX4 thin air frame and sodium by hand | accepted, not started; needs ER3, the table block, TX0, TX3 (TX0 and TX3 now on main). Called the exosphere in the app (Alex, 1 Dec). The sputtering source must read the star's dated mass ejections (O10's keyed events), not only the mean wind, so an airless world's exosphere thickens in a storm on its date |
| TX5 Orac adds the other gases from papers | accepted, not started; needs TX4, ND5 |
| TX6 bubble under gusts and rain onto ground | accepted, not started |
| TX7 turnover and flux ropes | dropped by Alex, 1 Dec |
| TX8 hand-over to rock-vapour atmosphere, TX9 sodium filter and pick-up wave sensor | accepted, not started |

## Sources

Read on 1 Dec 2026 through Consensus (5 searches) and one page fetch. Of Alex's four links, two could not be fetched from the cloud (nature.com, agupubs) and were read as abstracts through Consensus; the PubMed page returned nothing; the video was read as title and chapters only. The design's section 12 marks which papers were read only by title.

## Who builds it (no owner yet; the coordinator assigns when each "needs" is met)

TX0 data sheet thread; TX1 heat flow thread; TX2 proven core (surface); TX3 small bodies; TX4, TX6 light thread; TX5 Orac; TX8 climate thread; TX9 lens thread. The cost of each part in a browser is in the design's section 7A.
