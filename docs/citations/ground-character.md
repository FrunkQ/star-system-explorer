# Citations: ground character and the landform table (track GU, GU3)

References relied on by the ground character (`crates/sse-surface/src/ground.rs`, constants in
`packs/base-surface/ground.json`) and the landform table (`crates/sse-surface/src/landforms.rs`, rows in
`packs/base-surface/landforms.json`). Written 5 Dec 2026 from memory: every row is unverified until the
run-through checks it (`handover/citations/`). Stand-in values are in the fudge register (rows GU3-*).

| Where | Reference | What is relied on | Status | Checked |
|---|---|---|---|---|
| ground.rs roughness | Shepard, M. K. et al. 2001, JGR 106(E12), 32777, doi:10.1029/2000JE001429 | natural terrain is self-affine over metres to hundreds of metres: RMS height σ(L) ∝ L^H with Hurst exponents mostly 0.5 to 0.9; rough young lava near the low end | unverified (from memory) | |
| ground.rs loose layer, airless | McKay, D. S. et al. 1991, in Lunar Sourcebook ch. 7, Cambridge University Press | lunar regolith 4 to 5 m deep on the maria, 10 to 15 m on the highlands | unverified (from memory) | |
| ground.rs rocks | Golombek, M. and Rapp, D. 1997, JGR 102(E2), 4117, doi:10.1029/96JE03319 | cumulative fractional area of rocks larger than D: F(D) = k e^(−q D), q = 1.79 + 0.152 / k | unverified (from memory) | |
| ground.json rocks.break_myr | Basilevsky, A. T. et al. 2013, Planetary and Space Science 89, 118, doi:10.1016/j.pss.2013.07.011 | metre boulders on the Moon are mostly destroyed within about 150 to 300 Myr | unverified (from memory) | |
| ground.rs small craters | Gault, D. E. 1970, Radio Science 5, 273, doi:10.1029/RS005i002p00273 | small craters saturate at an equilibrium whose cumulative slope is about −2 | unverified (from memory) | |
| ground.rs dunes; landforms barchan | Claudin, P. and Andreotti, B. 2006, Earth and Planetary Science Letters 252, 30, doi:10.1016/j.epsl.2006.09.004 | the smallest dune wavelength scales with the drag length (ρ_grain / ρ_air) d on Earth, Mars and Venus | unverified (from memory) | |
| ground.rs frost polygons | Mellon, M. T. 1997, JGR 102(E11), 25617, doi:10.1029/97JE02582 | thermal contraction polygons in ice-rich ground, spacing set by the depth the yearly cooling reaches | unverified (from memory) | |
| landforms spatter-cone, cinder-cone | Wood, C. A. 1980, Journal of Volcanology and Geothermal Research 7, 387, doi:10.1016/0377-0273(80)90040-2 | fresh cinder cones stand about 0.18 of their base width | unverified (from memory) | |
| landforms small-shield | Guest, J. E. et al. 1992, Journal of Geophysical Research 97, 15949, doi:10.1029/92JE01438 | small volcanic shields on Venus are mostly under 20 km across and a few hundred metres high | unverified (from memory) | |
| landforms cinder-cone pressure | Head, J. W. and Wilson, L. 1986, Journal of Geophysical Research 91, 9407, doi:10.1029/JB091iB09p09407 | Venus's surface pressure inhibits the gas exsolution and fragmentation that drive explosive eruptions | unverified (from memory) | |
| landforms sinkhole | Ford, D. and Williams, P. 2007, Karst Hydrogeology and Geomorphology, Wiley, doi:10.1002/9781118684986 | dolines form where water dissolves soluble rock; their number rises with recharge | textbook | |
