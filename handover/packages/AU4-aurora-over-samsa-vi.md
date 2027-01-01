# AU4: a big aurora over Samsa VI, hidden by cloud and lighting it

Alex, 1 Jan 2027: "can we give Samsa VI a big aurora - see it glowing behind the clouds and shining above the clouds - great atmosphere if we can give it a mag field to make ir happen?"

## What the world has
- It makes its own field already: 44 microtesla at the ground, held off the star's wind at about 12 radii. Calm nights give 43 GW in an oval 66 to 73 degrees from its magnetic equator, its green about 94 km up.
- The pack (0.2.7) authors one thing: the field leans 47 degrees, as Neptune's does, toward 122 degrees west. The landing is then at about 58 degrees magnetic, with the oval of a storm almost overhead.
- The storm is the star's own. In the campaign as it opens, an ejection of 5.5e12 kg at 706 km/s strikes at about year 1, day 238, 12:00 and blows for 27 hours: 299 GW, seven times the calm. Another universe draws other storms.
- Full night and the cyclone are both over the landing from about 20:00 to midnight that day (`landing-film.mjs --later-h 36`).

## Faults found and mended
- Cloud did not hide the aurora at all from the ground view: it shone straight through a storm deck. It now passes only what the cloud and rain let through (`weather.lets`).
- An aurora lit nothing. It now lights the ground and the cloud tops, brighter under the oval and dark away from it (`auroraOnGround`, `gpu-aurora-ground.ts`; fudge F-AU7), and the cloud carries it down to its underside as it does any light.
- From high up, nothing was drawn between level and the world's edge, so a black band stood between the clouds and the aurora. A look under the level now goes down to its lowest place and out again.
- `field.tilt` was written in degrees though its record says radians, so a pack's own tilt would have been read wrong. Radians everywhere now.
- A tilted field leaned toward longitude 0. New fact `field.tilt_longitude` says which way.

## Evidence
- `another_bug_hunt_pack.rs`: the pack's 47 degrees reach the field read. `aurora.test.ts`: the lean; the light on the ground within a fifth of the whole sky added up, none by day or far from the oval. `weather-light.e2e.mjs`: a thick deck hides an aurora, a clear sky does not, and a top under the oval is lit while one far off is dark.
- No core golden moves.
- Pictures: project files `sse4/handover-screens/AU4-screens/`.

## For the deep clouds (CD1)
`gpu-weather.ts` `dayAt(xy)` is the light on level ground at a point of the site's plane with the aurora's in it; `lets(d, dist)` is what the cloud leaves of a wide glow. Both are to be used by the deep cloud in place of the flat deck's.

## Not done
- The glow inside cloud is even: it has no brighter side toward the curtains.
- The ground's own light is the site's, the same all round; only cloud tops change with place.
