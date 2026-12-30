# RG1: the ship's landing display, in green and red

30 Dec 2026. Alex's words (00:45 UTC): "later park of decent shwoing hud on greenscreen - landing diamonds - landing site
highlighted in red... 2 colour greenscreen - red and green give us more fun options - like RED alert... so lets do this right."

## What was built

- **`renderer/src/landing-display.ts`** holds every sum: where the diamonds stand on the kernel's own path, the ring round
  the site, the figures of the moment, what is wrong, and when the screen flashes. Nothing in it knows a world or a craft.
- **`views/surface/src/LandingDisplay.svelte`** draws it over the ship's screen (`display === "screen"`), under the scan lines.
- **Green is normal; red is the site and whatever is wrong.** Red never says a thing alone: the site has brackets and its
  name, a warning has a triangle and words, an alert has its words, striped bars and a flash. Both inks are tested for
  contrast for normal sight and for eyes that see no red.
- **Red alert** comes on by itself when a figure passes its limit, and the game master's "Red alert" button calls it or
  stands it down. It goes to the players with the landing (`LandingShow.film.alert`).
- **It is guidance, not a stick**: nothing on it can be flown.

## Several displays

Alex, 30 Dec: "kept onscreen the whole time. i wanna try a multiscreen setup". A players' screen follows the game master's
view of a landing unless it is given one of its own ("Seen from", `data-seat-view`, `PlayerContext.landing_view`). The choice
is kept under the display's name (`landingViewKey`), so screens opened from the Switchboard's "On this computer" come back
with it. On Watch the game master has the screen and their view wins. A clean output has no controls: `&landing=screen`.

## Hills from above

Alex, 30 Dec: "is that really how flat the map is here". It was not: within 10 km of the Samsa VI pad the ridges stand 1,360 m
over it, but a grid seen from above says nothing of height. On the ship's screen (`SurfaceFrame.relief`) the filled ground is
brighter the higher it stands and carries contour lines every 10, 50, 250 and 1,250 m, each set gone where it would crowd,
and the grid is fainter. Coarse sheets must give their corners' heights (`kernel_z`): read from where a cell 100 km wide
lies, the world's curve shows as rings of false hills.

## Rules that are easy to break

- A warning is told from the moment's figures, never from how the flight is known to end.
- Diamonds stand at even ratios of the way left, so their spacing looks the same from orbit to the last metres.
- Lines are drawn already bent (`ontoGlass`), because the page's own glass filter has 256 steps and leaves stairs at 4K. Where
  the page's filter is in use (the picture is not a canvas of ours) `glass` is 0, or it would be bent twice.
- The flash is timed by the picture's clock, not by CSS, so filming one picture at a time gets it right. It is under one
  flash a second, and steady where motion is reduced.
- The window's frame is not drawn on the ship's screen, but the view still counts as aboard, or the ship is drawn too.

## Filming

`scripts/trailer/landing-film.mjs --takes screen`, with `--alert FROM,TO` to call a red alert over that stretch of the film.
