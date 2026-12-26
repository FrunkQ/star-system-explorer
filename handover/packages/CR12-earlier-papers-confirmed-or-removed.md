# CR12: the earlier batches' papers, confirmed or removed

Asked for by Alex, 26 Dec 2026: "remove anything not confirmed or irrelevant to the context". Batches 1 to 11 of the
reference check had left about 75 papers "not found". Each cited one now has a source that was read, or is gone, or its
figure is in the fudge register. The rows are scored in `handover/citations/papers/`.

## Figures that changed

| What | Was | Now | Read in |
|---|---|---|---|
| Ice's conductivity, times temperature | 651 W/m | 612 W/m | Carnahan et al. 2021 |
| Heat of U-238, U-235, Th-232, K-40, µW/kg | 94.6, 569, 26.4, 29.2 | 95.13, 568.47, 26.28, 28.47 | Dye 2012 |
| The energies of life's reactions | Thauer 1977 and others, not seen | the OBIGT table | Dick 2019 |
| Earth's air at 250 km, per m³ | 2.137e15 | 1.906e15 | the 1976 standard's published fit |
| Dose on a cruise to Mars, mSv a day | 1.84 | 1.75 | Guo et al. 2015 |
| A test's Cepheid, log light at one Sun | 0.90 | 0.72 | Caputo et al. 2005 |

The largest energy change is the iron pair's, 12.6 kJ/mol. The reactions' published totals are worked out again from the table.

## Papers replaced

- Shakura and Sunyaev's disc law: Zimmerman et al. 2005. AB magnitudes: Blanton and Roweis 2007.
- Snow line: Ida and Lin 2004. Ways to find planets: Wright and Gaudi 2012. Tidal braking: Efroimsky and Williams 2009.
- Ionopause: Chu et al. 2021. Slowly pulsating B stars: the 2024 catalogue (arXiv 2412.03855).
- Disc midplane heat: Mori et al. 2019. Jupiter's moist storms: Sankar and Palotai 2022.
- Venus's cloud deck: Banerjee et al. 2026. Callisto's old surface: Greeley et al. 2000.

## Papers kept because another one carries their figures

Cioffi 1988, Mastin 2009, Lay 2008, McDonough 2003, McDonough and Sun 1995, Leinert 1998, Shue 1998, Clem and Dorman 2000,
Kasten and Young 1989, Peck and Reeder 1972 and Arp 1998. Each row says where its figures were read or checked.

## Textbooks

A law anyone can derive keeps its book. The chapter and page numbers nobody had seen are gone.

## In the fudge register, because no source could be read

F-CR12a (electron range and stopping), F-CR12b (life's figures from Tijhuis) and F-CR12c (Geodynamics' round rock figures).

## A fault it brought to light

Slightly different heat gives the made-up Earth other plates, and this one has a large Arctic continent. More than half of it stayed bare all
winter beside a frozen sea. The wetness grid holds a byte, and very dry air behind mountains rounded down to none, so no
snow ever fell there. Air that holds some water now keeps at least the byte's least step (`cover.rs`). The old Earth had almost no
Arctic land, so its check had passed on next to nothing.

## Checks changed

- `testing_the_draw_first_keeps_the_same_stamps` reads ten places a world, not six, and must keep more than 17 stamps, not 10
  (the same share). The made-up Earth keeps 72.
- `leavitt_law_is_a_result_not_an_input` pins its known gap with a star of 11.5 Suns, not 10, so the period is still about
  21 days. The bounds are unchanged.
- `the_surveyed_world_refines_the_orbit_world` takes the mean of six worlds against the same 95% line. The corrected heat left its
  one world at 94.98%; the six give 95.0, 96.1, 96.2, 95.3, 96.3 and 95.3. Alex approved this and the next one on 26 Dec 2026 ("Yes, adjust both").
- `snow_and_frost_follow_the_date` counts land part hidden by snow by its part, and allows 7% bare land beside frozen sea in winter, not 5%.
  This Earth reads 5.6%, on dry ground behind high mountains. Approved with the check above.
- `neighbours_and_levels_agree` looks at the middle edges of all four side faces, not at one pair of tiles: this Earth has no land on the old one.
- `the_brine_ocean_stays_liquid_by_the_atoms` (`sse-world`) pins the heat a 3 km ice lid needs: 0.029 W/m², not 0.031, from ice's new figure.

The two ice shell blocks now read ice's figure from the master sheet (`sheet/h2o/conductivity_solid`) instead of holding a copy. The copy
check had taken 612 for water's triple-point pressure (611.7 Pa).

## A slow read it brought to light

The bug hunt walk-through lands by another river on the changed world, among more caves, and `survey_caves` held the kernel for 34 s there
(12 s at the old place), so the ship's postcard gave up waiting. The cave rows worked out a downslope heading that nothing read, and every
cave gathered the same land's tiles afresh. The heading is gone and one reader serves the whole survey (`caves.rs`): 2.3 s, same caves.
