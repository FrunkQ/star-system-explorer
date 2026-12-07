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
