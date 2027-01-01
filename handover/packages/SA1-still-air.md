# SA1: still winter air near the ground, and how long air remembers a sea (31 Dec 2026)

Thread "Bring back green on Earth", after EV2, in the coordinator's agreed order. Alex's standing limits: each world's own
values for any liquid, never tuned to Earth's maps, no big slowdown.

## What was wrong

The climate gives a belt one temperature, as if its ground and its air were well mixed. In a dark, calm winter they are
not. Fairbanks averaged -9 C in January; it is really -22. Inland from 60 N January was 16.8 K off at the stations.

## The laws

- `sse.climate.sky_glow`: how much of the ground's glow the sky gives back, from what the place sheds to space.
- `sse.climate.still_air`: the ground's loss against what the wind brings down. Cold air is heavy, so the wind loses its
  hold as the gap grows. What the place sheds to space stays the same: the ground is colder, the air above warmer. Averaged
  over the belt's own spread of winds, over land and over frozen sea.
- `sse.climate.air_remade_time`: how long the ground takes to remake the air over it, from the column's heat, the wind and
  the glow, and from the vapour an open sea gives off, which carries heat to the air too. Any liquid. It replaces 2.5 days
  typed for every world (fudge pq15-air-mass-time). Earth 3.1 days (4.6 if its sea were gone), Mars 6.6, Titan 321.

The gap is never wider than from here to the warmest air on the world that season. Without that, Titan's ground fell by
3 K although no air on Titan is warmer than its ground's by more than half a degree.

## Before and after

At the 68 stations (NOAA, 1991 to 2020), root mean square, K:

| | before | after |
|---|---|---|
| yearly swing, all | 8.6 | 7.9 |
| yearly swing, coasts | 5.1 | 5.1 |
| yearly swing, 30 to 45 N | 6.5 | 6.2 |
| January, inland from 60 N | 16.8 | 12.1 |
| July, inland from 60 N | 5.2 | 5.5 |
| Omaha, swing too small by | 5.5 | 7.5 |
| Dallas, swing too small by | under 5.0 | 6.1 |

Fairbanks's January is -16.2 C, was about -9. Land under lasting ice, as a share of the land in that belt:

| | before | after |
|---|---|---|
| Earth, 60 to 90 N | 0.08 | 0.11 |
| Earth, 60 to 90 S | 0.94 | 0.99 |
| a cold Earth with half its sea, near one pole | 0.77 | 0.80 |
| Titan, any belt | 1.00 | 1.00 |

Mars and Venus get no chill: Mars's air hardly glows, and Venus's sky gives everything back.

## Tried and dropped

- Mountains that hold the sea's air back, my guess in EV2's log for North America's small swing: tried at four strengths, no
  better.
- Still air alone, with the old 2.5 days: the far north is better (January 11.4, every old limit holds) but 50 to 60 N inland gets worse (January 6.0, was 3.4; now 4.5).
- The air's time without the sea's vapour: 4.1 days, and Omaha's swing 10.6 too small.
- The slower wind over land in the air's own time: swings between 30 and 45 N got worse (7.3). Air on its way crosses land
  and sea, so the time reads the wind over the world's mean ground.

## Time

17 ms of a 91 ms climate in the test build, against about 2 s for a survey. Ground that a dead calm leaves warm is passed over.

## Checks

New, in `still_air_tests.rs`: the chill pays for the heat lost; calm is colder than windy; dark winter land is chilled and
summer and the equator are not (fails with the chill left out); Moon, Mars, Venus and Titan have none (fails without the
warmest-air limit); the air's time follows each world's own air (fails with one time typed for all).

July inland from 60 N is 5.5 K off, where the limit was 5.3. Alex, 31 Dec: "Yes, allow 6.0 for now"
(cmsg_01GfHXPYo5jriztTyorb19BHWzmgDtCww8xbtGpzZ4wz2R), asked when it stood at 5.9; the limit goes only to 5.6. January's tightens
from 17.5 to 12.6. The card did not say that Omaha and Dallas were over theirs too: the check stopped at its first failure. It now
reads every limit before any fails. Omaha's and Dallas's swings may be 7.6 and 6.2 K short (were 5.6 and
5.0): Alex, 1 January 2027, "Yes, allow 7.6 and 6.2 for now", on the card asking "Let Omaha and Dallas swing a little
less than real for now?".

## Left

- `SA1-layer-one-height`: no deep cold pools, no valleys. `SA1-chill-laid-on-top`: snow does not feel the chill.
- Far-north summers are too cool and North America's winters still too mild.

## Stored answers that move

Recorded with HA1 on main 977744ed3 (auroras in). Joined later with snow and virga (WX, PR 1597): the same four
`place-weather` lines were recorded again on the joined code, and nothing else moved. HA1's log lists its own; these are the rest.

- Core: 161 (Earth's survey: a settlement takes another site), 280 and 287 (Earth's climate by belts: rain and cloud by under
  1%), 283 (Earth's report), 282 (Titan's field, in the seventh figure).
- `ground` 6 and 16: Earth's ground by 0.001 to 0.005 K. `landforms` 14 and 15, `living` 3 and 8, `light` 6, `groundworks` 18
  (a lake 0.16 m lower): Earth, small.
- `floating` 3 and 4, and the sea under 7: water denser in the seventh figure.
- `place-weather` 1 to 3: Earth's sky on the day read is cloudier (0.38 to 0.55, 0.961 to 0.962). At 45 N the same
  storm now rains from a wide front, 7.0 mm a day, where it was a thundercloud's 5.0; the page's words test reads that figure
  from the stored answer now, not from a copy. 5: Titan, 0.00003 K.
- `sound` 1 and 3: Earth's air carries sound 0.2 m/s slower, a third of a kelvin cooler; Titan in the eighth figure.
- `surface-cover.json`, `surface-wear.json` where they hold Earth, Titan or the test worlds with seas.
- `weather.json`, `weather-swap.json`, `weather-storms.json`: the weather run over the new climate.
