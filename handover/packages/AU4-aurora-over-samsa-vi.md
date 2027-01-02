# AU4: a big aurora over Samsa VI, hidden by cloud and lighting it

Alex, 1 Jan 2027: "can we give Samsa VI a big aurora - see it glowing behind the clouds and shining above the clouds - great atmosphere if we can give it a mag field to make ir happen?"

## What the world has
- It makes its own field already: 44 microtesla at the ground, held off the star's wind at about 12 radii. Calm nights give 43 GW in an oval 66 to 73 degrees from its magnetic equator, its green about 94 km up.
- The pack (0.2.7) authors one thing: the field leans 52 degrees (between Neptune's 47 and Uranus's 59), toward 155 degrees west. The oval of a storm then lies along the drop ship's way in, over about 25 to 50 degrees west of the colony, so she comes down from above it, through it at 94 km and out under it (Alex, 2 Jan: "the whole night appraoch above the planet showing it as we dive right into it"). Over the colony itself it stands low in the sky.
- The storm is the star's own. In the campaign as it opens, an ejection of 5.5e12 kg at 706 km/s strikes at about year 1, day 238, 12:00 and blows for 27 hours: 299 GW, seven times the calm. Another universe draws other storms.
- Full night and the cyclone are both over the landing from about 20:00 to midnight that day (`landing-film.mjs --later-h 36`).

## Faults found and mended
- Cloud did not hide the aurora at all from the ground view: it shone straight through a storm deck. It now passes only what the cloud and rain let through (`weather.lets`).
- An aurora lit nothing. It now lights the ground and the cloud tops, brighter under the oval and dark away from it (`auroraOnGround`, `gpu-aurora-ground.ts`; fudge F-AU7), and the cloud carries it down to its underside as it does any light.
- From high up, nothing was drawn between level and the world's edge, so a black band stood between the clouds and the aurora. A look under the level now goes down to its lowest place and out again.
- `field.tilt` was written in degrees though its record says radians, so a pack's own tilt would have been read wrong. Radians everywhere now.
- A tilted field leaned toward longitude 0. New fact `field.tilt_longitude` says which way.

- The ground view showed the aurora over the site even when the craft was thousands of kilometres out. It is now the one over the eye.
- From space the lean did not turn with the world (the shell was turned by its pole alone), so a leaning field's ovals stood at the wrong longitude, Earth's too (`auroraTurn`).
- The folds were laid in each view's own frame, so the same ribbon had another shape from space than from a ship, and would have crept as she flew. They are laid in the globe's frame everywhere (`AuroraSky.globe`).
- From over the layer the ground view drew nothing where there was ground behind the glow. The near part of such a look is now drawn before the ground and the cloud, and the meter reads it.
- Rays stood as an even comb (RTX 4070, 2 Jan). Changing the waves moved the fault (beads, then a finer comb): distance takes the fine waves and leaves one alone. Rays are now chance heights, in groups, and each is drawn no finer than a step or a pixel (`uneven`, `GROUPS`, fudge F-AU6).
- A dark line stood over the cloud tops: thick air took light out of a look along the horizon and gave none back. It now sends on the aurora's light from all round (`auroraInAir`, fudge F-AU8).

## Hours (`landing-film.mjs --later-h`)
Sunrise drowns it: 36 is full night, 44.7 has ribbons over an orange dawn, 45.2 has none at the colony. At 45.9 the way in is still in full night and the landing in grey daylight. By day the cloud shows no green: the sun is hundreds of thousands of times brighter.

## Evidence
- `another_bug_hunt_pack.rs`: the pack's 52 degrees reach the field read. `aurora.test.ts`: the lean; the light on the ground within a fifth of the whole sky added up, none by day or far from the oval. `weather-light.e2e.mjs`: one aurora drawn from space and as the sky over an eye is the same picture within a tenth from 300, 120, 96 and 63 km, looking down, level and up (red with the mends taken out); a thick deck hides an aurora, a clear sky does not, and a top under the oval is lit while one far off is dark.
- No core golden moves.
- Pictures: project files `sse4/handover-screens/AU4-screens/`.

## For the deep clouds (CD1)
`gpu-weather.ts` `dayAt(xy)` is the light on level ground at a point of the site's plane with the aurora's in it; `lets(d, dist)` is what the cloud leaves of a wide glow. Both are to be used by the deep cloud in place of the flat deck's.

## Not done
- The glow inside cloud is even: it has no brighter side toward the curtains.
- The ground's own light is the site's, the same all round; only cloud tops change with place.

## A ribbon across her path (2 Jan 2027)

Alex asked whether she crashes through the aurora. PR 1613's warm high air put the glow at 125 km, where she is 47° west of the
colony at 7.4° N, and the nearest ribbon passed 240 km to her left. Where the folds start is a free choice (F-AU6), so their
phases and the wander's were searched for a bright ribbon that crosses her track at 122 to 128 km, steeply, so that small
changes to the flight still meet it. The field, its lean, the light and the number of curtains are as before. Seen in software
drawing with the night shots (TV22): the ribbon stands ahead at 141 km, she is in it at 125, and it is behind her at 121.

## Each ribbon has its own gaps (2 Jan 2027)

On the RTX 4070 the beads are gone, but the rays stopped dead on both ribbons at one place. Every curtain read the same run of
chance heights, and where a group was weakest its rays almost vanished. Each curtain and each size of ray now starts at its own
place in the run (`SALT`), and the weakest group keeps nearly half a ray's strength (`GROUPED`). Seen in software drawing; not
yet on the card. Goes up after PR 1625.
