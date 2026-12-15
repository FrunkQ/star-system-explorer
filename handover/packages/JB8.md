# JB8: storms carried in their band, and vortices that meet merge

Track true-air (stirring). Asked by the coordinator, 6 Dec: three stirring tests failed under the field draws
(thread "Replace the slow hash with a field draw"), faults the old draws never hit. Fixed at the cause, no seeds
re-picked, no test loosened.

## What was wrong

- **jb1_jupiters_eastward_jets_hold_its_eddies** (colour kept 0.83): a storm's own winds were cut off between 2.5 and
  3 radii, where its Gaussian stream function is still 4 per cent of its peak. The cut made a ring of wind of over a
  quarter of its peak: 85 m/s round the new draws' 14,000 km oval near 30°S, dragging its band's cloud across a jet.
- **ws4_with_no_eddies_a_band_edge_stays_straight** (read 14,979 km away): the same oval's winds reached across the
  jets into the band at 41°S and pushed cloud there along its row for the weeks it took to pass.
- **ws4_a_storms_outline_keeps_its_shape_for_a_renewal** (aspect 3.29 against 1.53): the draws put two ovals at 54°S,
  0.04° apart in latitude with different drifts, so during the test's renewal one's centre passed inside the other's
  outline. Nothing can carry two overlapping storms each turning as one body; the kernel drew each oval alone.

## What changed

- `stirred.rs`: a storm's stream function ends between 3 and 4 radii over the last radius (ring about 3 per cent of
  its peak); beyond each jet that holds it (`barriers::storm_holds`, the eddies' Dritschel and McIntyre threshold on
  its peak wind and width, nearest four in reach; a jet the storm has pushed aside holds at its rim) it is screened by
  `barriers::storm_screen`. The carry table carries each storm's holds; `stirred-carry.ts` and `stirred-gpu.ts`
  (six texels a storm) do the same sums. Fudge row `jb8-storm-winds-screened-by-held-jets`.
- `giants.rs`: `merge_vortices`. Like-signed vortices in one hemisphere and one band of the jets merge when their
  ellipses touch (Sánchez-Lavega et al. 2001, Oval BA; Youssef and Marcus 2003): both records end there and a
  record `<larger id>+` goes on from the larger's place and drift with both areas, the larger's strength, and its
  shape from the shear. Families are drawn from two lives back to one ahead so a merger is the same whichever day
  asks. Fudge row `jb8-like-signed-vortices-merge-on-contact`. Goldens weather-storms and weather-giants re-blessed;
  the renderer's carry reference re-blessed.

## Pale giants (9 Dec 2026, same PR)

Alex 9 Dec: "fix the pale gas giants first" and "why are the colour still off". The trailer frames (grey-banded
Jupiter, grey Neptune with a magenta limb, both egg-shaped) were not the kernel's colours:

- The kernel's colours stand against observed albedos (Mallama et al. 2017, B, V, Rc): Jupiter blue/green 0.85 against
  0.82 and red/green 1.00 against 0.95; Saturn's globe 0.65 against 0.66 and 1.11 against 1.07; Uranus and Neptune 9
  to 24% too blue. New check `giants_colours_stand_against_observed_albedos` (sol_tests.rs). True Jupiter is a pale
  cream; that part is right.
- The grey was the giant's grey deck tiles, drawn while its True face was worked out: 20 to 40 s headless. Three
  causes, all fixed: the face's coloured decks (about a second's work) waited for the storms, curls and stirring
  (`readTrueFace` `first` now hands them over at once); the Body screen and the card read each giant's face a second
  time for themselves (`loadDecks`, its own kept store) behind the shared one, so they stayed grey after the chart had
  colours (they now follow the one store, `followDecks`); and the Body runtime was rebuilt on every new face (decks
  read tracked in its mount effect). Left: a selected giant can still wait behind another world's picture read already
  in flight in the kernel worker (13 s for Mercury headless).
- The magenta limb is the aurora at the recipes' default long exposure; the lighting thread owns it (exposure PR
  today; Eye as default is Alex's call).
- The egg is the card camera, 35 degrees round and 20 up from the star (a 40 degree phase, by design since 3 Dec)
  with a hard Lambert terminator; the limb's facets were the governor's 16 segments at 220 px. A globe now takes
  enough segments for its size on screen (`limb.ts`). A giant's soft terminator (its gas above the decks) is not drawn.
- Screens: project files `sse4/handover-screens/GIANTS-screens/giants-before-after-2026-12-09.png` (headless WebGL2 in
  a loaded container, so later than on a real GPU).

## Belts and zones against Hubble (13 Dec 2026)

Alex, 13 Dec: Jupiter in True was still "a cream-white ball with faint bands". The disc's mean colour matched
Mallama et al. 2017, so the mean test could not see it. Measured against Hubble's OPAL global maps (Simon et al.,
GO13937, doi 10.17909/T9G593, CC BY 4.0; 2015a zonal medians of the Minnaert-corrected maps, fetched on Alex's PC,
copies in project files `sse4/notes/opal/`):

| Jupiter 2015a, 395/502/631 nm | Equatorial Zone | North Equatorial Belt | belt over zone |
|---|---|---|---|
| Hubble OPAL | 0.609/0.859/0.869 | 0.340/0.539/0.686 | 0.56/0.63/0.79 |
| kernel before | 0.656/0.750/0.815 | 0.445/0.601/0.727 | 0.68/0.80/0.89 |
| kernel after | 0.641/0.794/0.829 | 0.316/0.602/0.728 | 0.49/0.76/0.88 |

Two causes, both fixed:
1. Kernel: the chromophore's index (Braude et al. 2020 table 3) starts at 450 nm and was held flat below, so the
   colour absorbed too little violet for its green. It is now carried on log-linearly at their own 450 to 500 nm
   slope (as Sromovsky et al. 2017 carried Carlson's). The zone's amount is refit to OPAL's zone (`zone_share`
   0.45 to 0.32); the belt's stays Braude's, which is also the best fit there. Fudge row pq13-chromophore-amount.
2. Picture: a giant's face was read at 24 cells a face edge (3.5 degrees) and each pixel blends the cells round it
   with a Gaussian of half a cell, on a 128 x 64 face the 1024-wide finer face is stretched from. Jupiter's bands
   are 4 to 5 degrees wide, so this kept about half their contrast. Giants now read 48 cells (`GIANT_AIR_N`) onto a
   256 x 128 face (`GIANT_FACE_W`): 0.84 of the contrast kept (renderer test), first picture about 7 s headless.

Checks: `jupiters_belts_and_zones_stand_against_hubble` (sol_tests; red on the old sheet and pack at 502 nm, belt
over zone 0.80 against 0.63 with 0.15 allowed, zone within 10%), and the renderer's band-contrast test.
Golden: area `from-here` only (the chromophore haze's optics in Jupiter's column); core unchanged.

Left open, honestly: the zone is still too absorbing in green for its violet (one index serves belt and zone);
the bands are many and narrow (about 12 jets a hemisphere, evenly spaced in sin latitude, sse_climate
`giant_band_edges`), where Jupiter's equatorial belts are broad and the bands narrow poleward. That layout feeds the
winds, storms and stirring, so changing it is its own piece of work.

CI follow-up (14 Dec): engine goldens `weather.json` and `weather-giants.json` re-blessed. Only Jupiter's field hash moved, from the colour change. `chromophore_is_thicker_over_belts_and_decks_carry_their_size` now checks the zone (0.015-0.025) and the belt (0.050-0.065) separately, in place of one shared 0.025-0.065 range.

## Broad belts and darker belts (14 Dec 2026)

After PR 1180 deployed, Jupiter filmed on Alex's RTX 4070 still read pale cream with faint bands. Two causes, fixed in
one piece of work:

1. Band layout. `giant_jets` counts round(½ sqrt(aΩ/U)) jets, which is the half circumference over one Rhines width
   at the equator; that count holds only if the width is the same at every latitude, yet `giant_band_edges` spaced
   the edges evenly in sin(latitude), which narrows the equatorial bands (Jupiter about 4°, against its ±7° zone and
   7 to 18° belt). The eddy speed is now taken to fall poleward with the band winds' own cos(latitude) envelope (the
   jets' own speed sets their spacing, near u_yy ≈ β, Ingersoll et al. 1981), so β and U fall together and every
   band is one Rhines width: edges evenly spaced in latitude, the count unchanged. One band coordinate,
   `giant_band_x` / `giant_band_lat` in sse_climate, replaces the sin mapping in giants.rs (zones, winds, storm
   placement, vortex contact), eddies.rs (bands, now with their true areas), stirred.rs `band_of`, regimes.rs (S6
   albedo) and the renderer (stirred-carry.ts `bandX`/`bandOf`, stirred-pack.ts, stirred-gpu.ts `agesAt`). Jupiter's
   bands are now 6.4° wide (fudge row 0400/0180 updated).
2. Belt colour. The colour column drew every colourant as a thin layer over the top of the air. Braude et al. 2020's
   chromophore Gaussians peak at 0.61 bar over the belt and 0.30 bar over the zone (width 0.25 in ln p), and over
   the belt that overlaps the top of the main cloud. Colourant rows can now say where they sit (`at_bar` belt/zone,
   `width_ln_p`), the aerosol carries it (`at_bar`, `width_ln_p` in the weather contract), and `sse_light::column`
   places a haze at its height, mixing it through the part of a whole-cover deck it shares heights with (one
   volume: depths, albedos and asymmetries added by extinction and scattering). That flattened the belt's colour
   across the spectrum as Hubble shows, but Braude's belt amount through this column still left the belt 12% too
   light in green, so the belt's `reference.tau` is refit to OPAL's NEB (0.078, Braude's ×1.3, inside Sromovsky et
   al. 2017's range) with `zone_share` 0.246 keeping the zone's 13 Dec amount. Fudge row pq13-chromophore-amount.

| Jupiter 2015a, 395/502/631 nm | Equatorial Zone | North Equatorial Belt | belt over zone |
|---|---|---|---|
| Hubble OPAL | 0.609/0.859/0.869 | 0.340/0.539/0.686 | 0.56/0.63/0.79 |
| 13 Dec (PR 1180) | 0.641/0.794/0.829 | 0.316/0.602/0.728 | 0.49/0.76/0.88 |
| 14 Dec | 0.646/0.794/0.829 | 0.318/0.560/0.712 | 0.49/0.70/0.86 |

Checks: `jupiters_belts_and_zones_stand_against_hubble` now allows 0.10 on belt over zone (was 0.15) and holds the
belt within 10% of Hubble's at each wavelength, and the North Equatorial Belt must be at least 6° wide (Hubble's
about 11; now 8 in 2° rows). Run against the 13 Dec code it is red. `a_haze_inside_a_cloud_is_mixed_through_the_part_it_shares`
(sse-light) covers the column.

Left open, honestly: the zone is now most of the gap (0.79 in green against 0.86, and too bright in violet); one
chromophore index for belts and zones cannot give both (Simon-Miller et al. 2001 argue for more than one colouring
agent). Jupiter's jets close up poleward faster than cos(latitude) allows; the next step there is an eddy speed by
latitude from each giant's own heat flux.
