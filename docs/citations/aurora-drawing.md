# Citations: aurora drawing (track VP-AU, visual polish design section 16)

References in `packages/renderer/src/aurora.ts` and the `aurora` pass (`passes.ts`), written 24 Nov 2026 for
VP-AU5 part 1. None has been fetched yet; each says what the code relies on. The heights, brightnesses and widths
are the oxygen stand-in's (docs/fudges.md, "Aurora stand-in") and go when MF9 part 2 gives the kernel's own.

| # | Reference | Relied on | Status | Checked |
|---|---|---|---|---|
| AU1 | Hunten, Roach and Chamberlain 1956, A photometric unit for the airglow and aurora, J. Atmos. Terr. Phys. 8, 345. doi:10.1016/0021-9169(56)90111-8 | the rayleigh: 10¹⁰ photons s⁻¹ m⁻² of column (10⁶ per cm²), into 4π | unverified | the unit is textbook; the DOI not fetched |
| AU2 | Chamberlain 1961, Physics of the Aurora and Airglow, Academic Press (AGU reprint doi:10.1029/SP041) | green line peak near 110 km, red line near 250 km; red a fraction of green in a normal oval | unverified | book not online |
| AU3 | Rees 1989, Physics and Chemistry of the Upper Atmosphere, Cambridge. doi:10.1017/CBO9780511573118 | typical oval brightness about 10 kR in 557.7 nm | unverified | book not online |
| AU4 | Feldstein and Starkov 1967, Dynamics of auroral belt and polar geomagnetic disturbances, Planet. Space Sci. 15, 209. doi:10.1016/0032-0633(67)90190-0 | the oval's width of a few degrees (stand-in 5°) | unverified | DOI not fetched |
| AU5 | Wyman, Sloan and Shirley 2013, Simple analytic approximations to the CIE XYZ color matching functions, JCGT 2(2), 1. https://jcgt.org/published/0002/02/01/ | the multi-lobe fit's coefficients (`cieXyz`) | unverified | coefficients written from memory; the test checks only that 557.7 nm is green, 630.0 nm red and 427.8 nm blue |
| AU6 | CIE 191:2010, Recommended system for mesopic photometry based on visual performance | colour vision fading between about 0.001 and 0.01 cd/m² (`COLOUR_VISION_CD_M2`) | unverified | standard not online; the range is the usual statement of the mesopic band's low end |

## Checked by Alex's Consensus pass (visual polish note section 17.2, `SSE4-visual-polish-citation-check.md` section 15, 24 Nov 2026)

Status as that check gives it. These confirm the stand-in's heights: green 110 km lies in the measured 100 to 115 km,
red 250 km in 150 to 350 km. They are the light thread's to use for MF9 part 2's lifetimes and heights.

| # | Reference | Relied on | Status | Checked |
|---|---|---|---|---|
| AU7 | Kawamura et al. 2020, Earth Planets Space 72. doi:10.1186/s40623-020-01229-8 | oxygen green 557.7 nm, lifetime 0.7 to 0.75 s, peak 100 to 115 km; red 630.0 and 636.4 nm, about 110 s, 150 to 350 km; N₂⁺ 391.4 and 427.8 nm, 100 to 120 km (lifetime: AU9a) | checked (Consensus pass) | Earth table, section 15 |
| AU8 | Kalogerakis et al. 2009, Ann. Geophys. 27, 2183. doi:10.5194/angeo-27-2183-2009 | the same Earth table | checked (Consensus pass) | as AU7 |
| AU9 | Whiter et al. 2023, Ann. Geophys. 41, 1. doi:10.5194/angeo-41-1-2023 | heights only: green peaks at 114.8 km on average, N₂⁺ 427.8 nm at 116.6 km | abstract read | not a source for the lifetime |
| AU9a | Bennett and Dalby 1959, J. Chem. Phys. 31, 434. doi:10.1063/1.1730370 | N₂⁺ 391.4 nm lifetime, 65.8 ± 3.5 ns | abstract read | the pack's 66 ns |
| AU10 | Dyudina et al. 2016, Saturn's aurora observed by the Cassini camera at visible wavelengths, Icarus 263, 32. doi:10.1016/j.icarus.2015.05.022 | a hydrogen giant's visible aurora: pink low, purple at 1000 to 1500 km, strong H-alpha (the check against which part 2's hydrogen lines are drawn) | checked, primary | quoted |
| AU11 | Knutsen et al. 2025, Detection of visible-wavelength aurora on Mars, Sci. Adv. 11(20), eads1563. doi:10.1126/sciadv.ads1563 | Mars's green line 101 ± 14 R: a long-exposure subject, near invisible to the Eye exposure | checked, primary | re-read in the pass |
| AU12 | Slanger et al. 2001, Science 291, 463. doi:10.1126/science.291.5503.463; Gray et al. 2014, Icarus 233, 342. doi:10.1016/j.icarus.2014.01.029 | Venus's green line (night airglow; stronger after ejections) | checked (Consensus pass) | section 15 |
| AU13 | Wagner, D. and Neuhäuser, R. 2019, Variation of the auroral oval size and offset for different magnetic activity levels described by the Kp-index, Astron. Nachr. 340, 483. doi:10.1002/asna.201913601 | the oval's centre about 4.5° from the magnetic pole toward midnight at every Kp, on an oval of about 20° to 25° radius (block `sse.glow.oval_night_side`, share 0.2, F-AU2) | verified (abstract and record) | abstract read through Consensus (PQ2b); the table not fetched |
| AU14 | Newell, P. T., Sotirelis, T. and Wing, S. 2009, Diffuse, monoenergetic, and broadband aurora: The global precipitation budget, J. Geophys. Res. 114, A09207. doi:10.1029/2009JA014326 | the energy coming down peaks on the night side (midnight bias 0.5, F-AU2) | unverified | abstract only (PQ2b) |
| AU15 | Tesfaw et al. 2023 (named in the block's source; the full reference is not recorded yet) | the largest auroral powers in the 18 to 02 hours of magnetic local time (supports AU14) | unverified | abstract only (PQ2b) |
| AU16 | Holzworth, R. H. and Meng, C.-I. 1975, Mathematical representation of the auroral oval, Geophys. Res. Lett. 2, 377. doi:10.1029/GL002i009p00377 | the oval drawn as a circle with its centre offset antisunward | unverified | textbook form; the DOI not fetched |
| AU17 | Knudsen, D. J. et al. 2001, Width and structure of mesoscale optical auroral arcs, Geophys. Res. Lett. 28, 705. doi:10.1029/2000GL011969 | 3126 steady arcs average 18 km wide, standard deviation 9 km (block `sse.glow.curtains`, F-AU3) | abstract read | through Consensus (AU3) |
| AU18 | Newell, Sotirelis and Wing 2009 (AU14) | the diffuse aurora carries 84 % of the energy with low driving and 71 % with high, and three times as much in all (block `sse.glow.curtains`) | abstract read | through Consensus (AU3) |
| AU19 | Mukhopadhyay, A. et al. 2022, Global driving of auroral precipitation: 1. Balance of sources, J. Geophys. Res. Space Physics 127. doi:10.1029/2022JA030323 | arcs' sources give up to 61 % of the power in hard driving (block `sse.glow.curtains`) | abstract read | through Consensus (AU3) |
| AU20 | Liu, Y., Richardson, J. D. and Belcher, J. W. 2005, A statistical study of the properties of interplanetary coronal mass ejections from 0.3 to 5.4 AU, Planet. Space Sci. 53, 3. doi:10.1016/j.pss.2004.09.023 | an ejection's depth, 0.34 au near Earth and growing as distance to the 0.92 (block `sse.glow.storm_wind`, F-AU4) | abstract read | through Consensus (AU3) |
| AU21 | NOAA, NASA, USAF 1976, U.S. Standard Atmosphere 1976. https://ntrs.nasa.gov/citations/19770009539 | O and O2 each about 12 % where aurorae glow (block `sse.glow.split_oxygen`, F-AU5) | as used by sol-field.json | the table's row, not re-read |

Note: the oxygen stand-in draws only where O₂ or O is in the air, so Mars's and Venus's green (from CO₂'s broken
molecules) waits for MF9 part 2's own lines, as rule 5 asks; it is not borrowed.
