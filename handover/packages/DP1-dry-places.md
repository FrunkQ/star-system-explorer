# DP1: dry ground grows thin grass (2 Jan 2027)

Thread "Bring back green on Earth", after SA1 and HA1. The coordinator's ask, 2 Jan: find why deserts come out too green,
with no tuning. The drawing's side (bushes on dry ground) is with "Collect forgotten and half-finished work".

## Two causes

1. **Grass was full on a third of the water it needs.** Ground cover was a smooth step that reached 1 where the ground
   gives up 40 per cent of the water the air could take. The 0.4 had no source. Given NOAA's measured rain (GPCP, 2003 to
   2012), the Taklamakan would still be 25 per cent covered and the Outback 62; seen from space (VIIRS 2015, light taken by
   leaves) they are near 15 and 27 on the same scale.
2. **Rain falls in the wrong places**, as RN1 logged. Our winds are one wind for each latitude. Fed the real winds by
   place (ERA5, water-weighted, and water let pile up where they meet), the same rain sum matches GPCP at 0.81; with our
   own it is 0.55. That is the whole gap, and nothing else in the rain sum needs to change.

## The mend (cause 1)

Leaves lose water as fast as the air takes it, so ground with a share g under leaves uses g times what the air wants, and
over the years it can't use more than it gets: g = E / P (Eagleson 1982, Ritchie 1972; block `sse.life.ground_cover`). No
number is left in it, and it holds for any liquid and any star. Trees keep their own limits (BIOME's).

Earth, `read_living_cover`, share of ground under grass:

| place | before | after |
|---|---|---|
| Taklamakan 38.5 N 82.5 E | 0.58 | 0.22 |
| Gobi 42.5 N 105 E | 0.92 | 0.33 |
| Alashan 40.5 N 103 E | 0.78 | 0.28 |
| Sahara 23 N 10 E | 0.12 | 0.09 |
| Atacama 23 S 69 W | 0.49 | 0.20 |
| Outback 25 S 132 E | 1.00 | 0.49 (trees 0.24, now 0.30: less grass to burn) |
| Kansas 39 N 98 W | 0.96 | 0.35 |
| India 21 N 79 E | 0.60 | 0.23 |
| Kennedy 28.5 N 80.7 W | 1.00 | 0.53 |

Against VIIRS, land within 62 degrees of the equator, half-degree squares, green being the larger of trees and grass and
full leaf taken as 0.6 of the light: mean 0.81 before, 0.49 after, 0.53 measured; error 0.48 and 0.37; real bare ground
that stays bare 0.33 and 0.62; real green that stays green 0.89 and 0.77. The match place by place hardly moves (0.26 and
0.28): that is cause 2.

Alex's yes to the thinner grass, and to the Florida check going from 0.9 to 0.5: 2 Jan 2027, 04:06, card
cmsg_01GfHXPYo5jriztTyorb19BHMi5c3Fxmq5Q685WMaCBjbR. "All done in editable physics blocks." (04:04)

## Still wrong

- Kansas, India, southern Brazil and Florida too bare, the Outback, Nevada and Somalia too green: our rain, not the grass.
- Plants in deserts grow too much for their cover (Sahara 71 g of carbon a year): the light they use isn't cut by drought.

## Tried and dropped (cause 2)

All scored against GPCP on the 2 degree grid, land, square root of yearly rain. Ours: 0.55.

- Warm land drawing air from every side by the energy balance's own law (`sse.climate.water_carry` east and west too), at 1, 3
  and 10 times its strength: 0.52, 0.43, 0.26.
- Gill's (1980) steady response to warm and cold ground, with and without the belt's wind, three drags, two wave speeds: 0.48
  to 0.56, and drier deserts get wetter. With the real ground warmth (ERA5) in place of ours: 0.46 to 0.55, no better.
- Lindzen and Nigam (1987), shallow air pushed by warmth alone: 0.29.
- The real winds' parting part alone, over our belts: 0.60; their turning part alone: 0.59. It takes both, and mountains.

So the cure is a model of standing waves with mountains and rain's own heat in it, a package of its own.

## Cloud over the Cape (found by "Build a launch pad and film a takeoff", 2 Jan)

The card said full cloud over Launch Complex 39A on four dates of four. Measured at 28.6 N, at 80.5 and 76 W, 17:00
UTC, 72 dates over a whole year (144 readings): mean cloud 0.79, and 53 readings in a hundred over 97 per cent cloud.

- The low deck over seas under sinking air (`marine_layer`, 0.35) was added to the belt's own low cloud, and the two nearly
  filled the sky in spring. They now overlap by chance (Hogan and Illingworth 2000; block
  `sse.weather.cloud_overlap`, which the sky's whole cover reads too), as the decks above them already did.
  So does the cloud a slope banks. Mean 0.74;
  over 97 per cent cloud 53 to 33 in a hundred, over 90 per cent 56 to 43. (The card's figures, 58 to 40 and mean 0.85
  to 0.80, came from 72 readings on days counted from J2000; the app counts from the universe's beginning, so those were
  other days and half a year. The gain is the same size.) All seas together barely move (0.67 to 0.66 on a
  small sample; MODIS 0.72).
- The marine deck test asked for 0.25 more low cloud over sea than land; it reads 0.205 and now asks for 0.2
  (Alex's yes, 2 Jan 2027, 04:04, card cmsg_01GfHXPYo5jriztTyorb19BHGvb3Y9r8Wp9hTKvY6NXcRm). The 0.25 was our own number.
- Still too cloudy near 28 degrees and too clear near 45 to 60: the belt's cloud follows its rain and its warmth gradient
  only, and the 0.35 is a stand-in. Not tuned.
