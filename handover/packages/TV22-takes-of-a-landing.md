# TV22: takes of a landing's film, and an aurora on the way in

Alex, 2 January 2027: "users will geta canned version with some randomisation and options of shots and angles in conematic"; and for the Samsa VI film "we will get the whole night appraoch above the planet showing it as we dive right into it".

- **Takes** (`packages/renderer/src/film-take.ts`). Every moment of the film has its hand-cut picture and, for most, one to three others. Take 0 is the hand-cut film; any other number deals a mix and small changes of length, the same one each time. The marks and the steady legs stay. No picture is cut to itself, and the touchdown is always watched from the ground unless that is left out.
- **On the film's bar**, under Cinematic: Take, New take, and Show: Window, Ship's screen, From the ground. Another take goes on from the same moment of the flight. Players' screens get the take with the camera, so they see the same film.
- **Cameras**: each has a few places to stand (`FILM_ANGLES`, the first of each as before), and a new one, Below, looks up past the craft at the sky. It can be followed too.
- **An aurora on the way in**: three shots over, in and under it (`glow`), on marks of its height, and the film opens 1.35 times as high as it glows. `glowOnWay` turns them on where the way in passes the glow's height over ground an aurora lights by a thousandth of a lux or more, in the dark (AU4's `auroraOnGround`). The Dunlin to Samsa VI at day 239, 06:05: over it from 146 km, in it at 137, under it at 121, and the fire from about 100; all seen in software drawing. Before the high air was mended (PR 1613) it glowed at 94 km and not 125: the shots moved with it, nothing was set again.

- **The glowing air has no hard rim** (`streaming.ts` `throughAir`): drawn as a shell of no thickness it was brightest at its very edge and ended there, a glass bubble over the night sky in the PC's 4K pictures. It now comes to its full light inside the rim, with the same mean light. An engine's flame is as it was.
- **Cabin lights down by night** (`lit-rooms.ts` `cabinNits`): a craft flying in the dark is lit inside like its instruments, 0.5 cd/m² and not an office's 150, turned up as its star rises. The window burned to a white disc while the camera was open for the aurora. Landed, its rooms are lit as before. Fudges: `docs/fudges/0850-night-flight-tv22.md`. Both seen in software drawing at 137, 110, 79 and 72 km; the graphics card is owed.

## The base in sight of the pad (Another Bug Hunt 0.2.8)

Alex, 2 January 2027: "Sams6 landing pad should have the colony within sight, so it's an easy walk. At the moment, they're too far apart."

- **Before**: 716 m apart in the set, about 620 m as put down in the sample universe, with jungle between. The adventure has the base in view ahead of those who step off the ship, and gives no distance.
- **Why moving it in the set was not enough**: each thing on the flood plain went to the nearest of the flood's own steps down the river, which are hundreds of metres apart. Two that stand within 400 m of each other in the set now keep to each other (`BESIDE_M`, `settle-dam.ts`): the first by the flood, the second laid out from it, each at its own height over the flood.
- **Now**: 150 m in the set and 158 m as put down in the sample universe, along the valley, the pad where it was, so the way in, the hour and the aurora are unchanged. The ground between fell 15 m; a made-up track joins the two (`TRACK_HALF_M`), 5 m down in 105 m, with a light half way. The lights and buildings keep the trees off it.
- **150 m is ours**: a jet of thrust F turned outward by the ground blows at about sqrt(F / air density) / r; the Dunlin's 190 kN gives about 4 m/s at the base's wall, 120 m off. ESTIMATED, by hand, from the usual law of a wall jet.
- **Off the river**: the second one moves straight back from the channel until its levelled ground leaves the banks alone (`offTheRiver`); else the base's bench buried the bank and its boat dock stood on dry land.
- **The light half way** keeps its share of the way between the two, so it stands by the track although the base moved back (`settle-set.ts`; the test goes red at 35 m without it).
- **Parked on the ground as it will be**: vehicles were parked by the slope before the levelling, so one truck stood half in the river. `flatOnceWorked` (`base-round.ts`) parks them on the top of what is levelled, never on its banks. Seen: both trucks level, one of them by the pad; dock and boat on the water.
- **Postcards**: ground cards find their things by name in each campaign, so they go to the new places. The landing zone, landing drop and drop ship cards wait for the new drop ship's shape.

## Next
Alex: let physics flows pick the shots, as they pick the faces of SF1. A pack would hold the rules for how much each view matters; looking ahead, not repeating a camera and the steady legs stay in the player; take 0 stays as the fallback.
