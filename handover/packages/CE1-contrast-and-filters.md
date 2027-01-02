# CE1: a contrast wheel and camera filters (1 Jan 2027)

Asked by: Alex, 1 Jan 2027, 11:25 UTC: "a manual wheel the user can tweak to get deep colour, obviously false as they
twiddled an enhancement control. Perhaps have that among other camera filters... stuff relevant to stellar stuff."

**What it is.** In True, the camera bar has a Contrast dial beside Compensation (Natural, then +1 to +10) and a Filter
button whose box stays shut until pressed: seven looks, one tap each, at 25, 50, 75 or 100%. Natural is the default
everywhere. An enhanced picture says "Enhanced" on the small bar, "Actual colour, enhanced" in the legend, and what was
done on its postcard, which keeps the settings.

**One step, in the one finish.** A wheel's stop and a filter make one `Grade` (`ui-contract/src/camera-filters.ts`), a row
of numbers for one switched step in `renderer/src/finish.ts` (`grade.ts`). No view has its own. Off, the extra pass is not
drawn. All of it changes the finished picture only; real light stays the Sensor's.

**How contrast works.** About the brightness round each place, read from a 64 by 64 blurred copy on the card, so Mars and
Mercury keep their brightness and Jupiter's belts part from its zones. Stop 7 is a power of 2.4, what NASA's map of Jupiter
(PIA19643) has over Hubble's measured brightness. Colour is pushed from halfway between grey and the colour round it:
from grey alone Jupiter goes yellow all over; from its own colour alone its zones go lilac and Mercury loses its brown
(the dropped Photo look did that).

**Found on the way.** In the pink nebula grey asteroids turned green: a place is now drawn back only by as much of its
surroundings' colour as it has itself. Minerals (`local` 1) still does it on purpose. A filter that prints black as a
colour ended at the edge of a globe's own canvas: the page's sky now carries that colour (`liftCss`), and so does the card.

**Where it is not.** Human eye, the magnetic field, mass and dark matter, bands that are not visible light, a star's disc,
the cosmic web, a black hole, and comparing worlds side by side.

**Known.** On the ground, the landing map is a chart picture: the bar is there, as its exposure dials are, and neither
changes the map. Behind a globe the stars keep their own colours under a black and white filter.

**Seen in the app** (headless, WebGL2): Jupiter, Mars, the Sun's nebula, the galaxy in Telescope, a landing on Mars, and a
Blueprint postcard of Mars, front and back. A Mars card takes minutes on software drawing, on main as here. Not timed on a
real graphics card.

**Left out.** Blue plate (an old blue-sensitive glass plate) and Blue eyepiece were drawn and left out of the first set;
both make Mars dull. To bring one back, add its row to `CAMERA_FILTERS`:
`blue-plate`: power 1.4, mono(0, 0.1, 1.05), black [0.07, 0.05, 0.035], white [0.98, 0.93, 0.84], grain 0.05;
`blue-eyepiece`: power 1.5, colour 1.2, mix [[0.5, 0, 0], [0.02, 0.85, 0], [0, 0.05, 1.15]].

**Pictures.** Project files `sse4/handover-screens/CF-contrast-screens/`. Fudge row: `ce1-contrast-and-filters.md`.
