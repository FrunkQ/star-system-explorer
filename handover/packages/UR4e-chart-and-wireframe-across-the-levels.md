# UR4e: the wheel crosses the top levels in Chart and Wireframe too

31 Dec 2026, thread "Put every level on one engine". After UR4b (True). Design sections 0, 18.1, 18.2, 18.8.

**What it does.** On the GM's Web, Filament, Galaxies nearby and Galaxy, one turn of the wheel now goes from the whole web to our
galaxy and back in all three styles, so by 18.1 these four are on the one stage.

- **Chart seen from above** is a page, not a stage. The wheel zooms the page on home and at the level's end turns to the next
  level's page at the same width. A copy of the page left stays on top, still zooming under the hand, until the next is drawn.
  `LevelPicture.page` with `pageHand` (`renderer/src/stage/level-picture.ts`): the same hand, limits and joins as the other
  styles, so there is still one set of level widths.
- **Wireframe and a turned chart** keep the camera from level to level and change at once.
- The web's flat slice follows the zoom (500, 200, 100, 50 Mpc), about home once it is smaller than home may be off the middle.
- Galaxies nearby draws at any width, not only its three reaches; the buttons still go to them. Its ink ground fills the frame
  (it was a square with empty sides), and the scale bar over it is drawn light (`FrameFill.dark`).
- Coming in on home, the galaxies nearby are asked for ahead of the join, through `session.want`.

**Removed.** Nearby's own drag code: the shared hand does it. Dragging a page from above slides it; it used to do nothing.

**Looked at**, in software: project files `sse4/handover-screens/UR4e-screens/`. `cluster.e2e.mjs` turns the chart's wheel in to our
galaxy, out to the whole web and back, on every run (it is not True).

**Traps**
- A page's width is measured across its shorter side, as the views draw it.
- `extent` in FoamMap is what a person asked for and drives the turned cube; `least` is the slice on the page.

**Not done.** 18.8 asks Wireframe's lines to fade by threshold; here one level's lines give way to the next at once. Players' screens
have no live upper levels. Galaxy to Local stars is UR5. **Not looked at:** a real graphics card, a phone.

Fudge UR4e-chart-pages.
