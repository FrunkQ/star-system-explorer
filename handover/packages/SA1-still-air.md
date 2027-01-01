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
  the glow. It replaces 2.5 days typed for every world (fudge pq15-air-mass-time, closed). Earth 4.1 days, Mars 6.6, Titan 133.

The gap is never wider than from here to the warmest air on the world that season. Without that, Titan's ground fell by
3 K although no air on Titan is warmer than its ground's by more than half a degree.

## Before and after

At the 68 stations (NOAA, 1991 to 2020), root mean square, K:

| | before | after |
|---|---|---|
| yearly swing, all | 8.6 | 7.8 |
| yearly swing, coasts | 5.1 | 5.2 |
| yearly swing, 30 to 45 N | 6.5 | 6.3 |
| January, inland from 60 N | 16.8 | 12.9 |
| July, inland from 60 N | 5.2 | 5.9 |

Fairbanks's January is -15.6 C, was about -9. Land under lasting ice, as a share of the land in that belt:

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
- Still air alone, with the old 2.5 days: the far north is better but 50 to 60 N inland gets worse.
- The slower wind over land in the air's own time: swings between 30 and 45 N got worse (7.3). Air on its way crosses land
  and sea, so the time reads the wind over the world's mean ground.

## Time

17 ms of a 91 ms climate in the test build, against about 2 s for a survey. Ground that a dead calm leaves warm is passed over.

## Checks

New, in `still_air_tests.rs`: the chill pays for the heat lost; calm is colder than windy; dark winter land is chilled and
summer and the equator are not (fails with the chill left out); Moon, Mars, Venus and Titan have none (fails without the
warmest-air limit); the air's time follows each world's own air (fails with one time typed for all).

July inland from 60 N is 5.9 K off, where the limit was 5.3. Alex, 31 Dec: "Yes, allow 6.0 for now"
(cmsg_01GfHXPYo5jriztTyorb19BHWzmgDtCww8xbtGpzZ4wz2R). January's limit tightens from 17.5 to 13.5.

## Left

- `SA1-layer-one-height`: no deep cold pools, no valleys. `SA1-chill-laid-on-top`: snow does not feel the chill.
- Far-north summers are too cool and North America's winters still too mild.

## Stored answers

Recorded once, on top of the companion tilt (PR 1561). Only worlds with air, a year and a ground move: Earth and the Earths
that stand in for others, and Titan in its last digits, by the time its air takes to be remade. No star, system or galaxy does.

- `contract.jsonl`: 5 lines (161, 280, 282, 283, 287), all ground or weather.
- Areas `floating` (5, the sea's warmth and so its density, in the fifth digit), `ground` (2), `groundworks` (1), `landforms`
  (2), `light` (1), `living` (2), `place-weather` (4), `sound` (2).
- `surface-cover.json`, `surface-wear.json`, `weather.json`, `weather-storms.json`, `weather-swap.json`. One tropical storm of
  the sample day is gone; the day's weather is drawn anew, so the wet sample place has 8.7 mm a day where it had 5.0.
- `reach/G/`: one new line for each of the three new blocks.
