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
