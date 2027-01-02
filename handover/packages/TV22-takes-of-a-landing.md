# TV22: takes of a landing's film, and an aurora on the way in

Alex, 2 January 2027: "users will geta canned version with some randomisation and options of shots and angles in conematic"; and for the Samsa VI film "we will get the whole night appraoch above the planet showing it as we dive right into it".

- **Takes** (`packages/renderer/src/film-take.ts`). Every moment of the film has its hand-cut picture and, for most, one to three others. Take 0 is the hand-cut film; any other number deals a mix and small changes of length, the same one each time. The marks and the steady legs stay. No picture is cut to itself, and the touchdown is always watched from the ground unless that is left out.
- **On the film's bar**, under Cinematic: Take, New take, and Show: Window, Ship's screen, From the ground. Another take goes on from the same moment of the flight. Players' screens get the take with the camera, so they see the same film.
- **Cameras**: each has a few places to stand (`FILM_ANGLES`, the first of each as before), and a new one, Below, looks up past the craft at the sky. It can be followed too.
- **An aurora on the way in**: three shots over, in and under it (`glow`), on marks of its height, and the film opens 1.35 times as high as it glows. `glowOnWay` turns them on where the way in passes the glow's height over ground an aurora lights by a thousandth of a lux or more, in the dark (AU4's `auroraOnGround`). The Dunlin to Samsa VI at day 239, 06:05: over it from 146 km, in it at 137, under it at 121, and the fire from about 100; all seen in software drawing. Before the high air was mended (PR 1613) it glowed at 94 km and not 125: the shots moved with it, nothing was set again.

## Next
Alex: let physics flows pick the shots, as they pick the faces of SF1. A pack would hold the rules for how much each view matters; looking ahead, not repeating a camera and the steady legs stay in the player; take 0 stays as the fallback.
