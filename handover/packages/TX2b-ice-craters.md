# TX2b: craters in ice are shallower

1 January 2027. Same thread as TX2a. The pack found Miranda's ground running from 57 km down to 24 km up, on a moon 236 km in radius. The cause was her craters.

## The cause

Every world used one rule: our Moon's rock (Pike 1977), moved to other worlds by gravity alone. A crater stays a bowl, a fifth as deep as it is wide, until the weight of its walls is more than the ground can bear. Then the walls slump, the floor rises, and it is far shallower. The width where that happens goes as strength over density and gravity. The rule had the gravity and left out the strength. On Miranda it put the change at about 300 km, so every crater she has was a bowl: one 200 km wide was 39 km deep.

## What it does now

- `sse.crater.ice_gives_way` (new): how much sooner ice slumps than rock, as (strength / density) of one over the other, and how much of the hole is ice. The strengths and densities are the data sheet's rock and ice, the ones that already settle how large a world must be to round itself. Nothing in it is fitted to craters.
- `sse.crater.fresh_shape` (1.1.0): takes those two. With no ice it gives the same numbers as before, to the last digit. In ice a bowl is 0.14 as deep as wide, and a wider crater starts as deep as the bowl it replaces and deepens as its width to the power 0.39. Both numbers are Ganymede's (Schenk 1991).
- How deep the ground is ice: the world's layer of water where its surface is frozen (`ice_ground::ice_depth_km`), from its own makeup or density. Never by name or class. A thin skin of ice over rock counts only for craters small enough to sit in it.
- All of it is settings on the blocks. The strengths are on the data sheet.

## Against what was measured

Only Ganymede's two numbers went in. The rest is worked out.

| | Worked out | Measured | Before |
|---|---|---|---|
| Bowls end, Ganymede | 2.3 km | 2 to 2.5 (Schenk 2002), 5 in older work | 17 |
| Bowls end, Rhea | 12.7 km | 12 ± 2 (Aponte-Hernández et al. 2021) | 92 |
| Bowls end, Charon | 11.6 km | 13 to 15 (Robbins et al. 2021) | 84 |
| Bowls end, Iapetus | 15 km | 11 ± 3 (Giese et al. 2008) | 109 |
| Bowls end, Miranda | 42 km | none seen up to 49, one unsure there (Borrelli et al. 2025) | 308 |
| Depth, Mimas's Herschel (135 km) | 10.6 km, with a peak | 10 to 12, with a peak | 26 |
| Depth, Hyperion's 225 km crater | 26 km, with a peak | about 35, with a peak (Basilevsky et al. 2025) | 44 |
| Depth, 50 km crater on Rhea | 3.0 km | about 3 (White et al. 2013) | 9.8 |
| Depth, 50 km crater on Iapetus | 3.3 km | 2.6 (Giese et al. 2008) to 3.3 | 9.8 |

Lowest and highest ground in the app, sampled every 4 degrees, km:

| | Before | Now |
|---|---|---|
| Miranda | -39 to +16 | -14 to +10 |
| Rhea | -44 to +29 | -15 to +11 |
| Iapetus | -40 to +28 | -15 to +9 (measured -10 to +13 on one side, Giese et al. 2008) |
| Tethys | -44 to +31 | -18 to +11 |

Our Moon, Mercury, Mars and Vesta do not move: they have no ice layer, and a test holds the Moon to Pike's line.

## What is still wrong, and written in the fudge register

- Wide craters on Europa, Ganymede and Callisto should be shallower still, because the ice below them is warm. Old ones also sag.
- Hyperion's small bowls should be deeper: it is full of holes.
- Pluto's peaks start at 10 to 14 km, here 5.
- On light rock worlds (Vesta) bowls end at too great a width. Left alone.
- Mimas is drawn about 60 km out of round before any crater, because every world just too small to round itself gets the same lumps. Not craters, and not mended here.

## Checks

`ice_craters_are_as_deep_as_measured` fails for every depth in it with the old rule, and says so in the test. `rock_craters_keep_the_moons_measured_shape`. `mirandas_craters_do_not_reach_halfway_to_her_middle` (kernel, the catalogued Miranda).
