# UR4b: one picture behind the Web, Galaxies nearby and Galaxy, and the wheel across them

Second piece of UR4 (design `handover/design/SSE4-one-render-engine-design.md`, section 0). Alex, 31 Dec 2026: "We should never
have more than 1 copy of a susyem", "Bing able to use the mouse wheel to zoom from gaactic thread to pebble is teh dream".

**What changed**, in True, on the GM's screens:

- **One picture stays open** behind the Web, the filament, Galaxies nearby and Galaxy (`renderer/src/stage/level-picture.ts`;
  the shell keeps it, views get it as `ctx.picture` and take a place with `sit`). It is the shared picture of UR4a with a view in
  front that has the hand, the port and the one quality recipe. Its element is carried from view to view, so changing level by
  the wheel keeps the renderer, its settings and what is on the screen. A change of level any other way starts it afresh.
- **The wheel goes on past a level's end**, in and out, from the whole web to our galaxy. The level left stays on the screen,
  still moving under the hand, until the next has drawn; then it goes over in 0.6 s. No wait for the kernel (section 0, rule 4).
  Zooming in closes on home unless a hand slid the view elsewhere. Only home, only today: another galaxy or another date ends at its own limits.
- **Galaxies nearby in True is 3D**: the same drawing as the Grand Zoom's (`views/cluster-map/src/NearbyGalaxies.svelte`,
  used by both), turned and zoomed by hand, with the camera's port. The marks lie over it through the same camera; the 40
  biggest are marked, and a press finds any other in the picture. Chart and Wireframe are as they were.

**Deleted.** `galaxyTypePicture` and its light, scars and torn companions (`galaxy-types.ts`, 257 lines to about 40), the three
neighbours' full charts read for their faces, the reads of far galaxies' collision marks and `session.galaxyAftermath`,
`biggestNeighbours`, `markedNeighbours`, the "Histories read" chip, the flat web behind the galaxies in True. This follows design 18.3:
every other galaxy is a quick type, and the galaxy you go into shows its own scars. So a far galaxy no longer shows a ring or
torn companions from outside (GE7 did). The kernel's `galaxy_aftermath` op stays and no page asks for it: the core lane's to keep or drop.

**Measured**, both built from this machine's same tools: page code 11,554,520 bytes before (main f06a434b), 11,561,079 after,
6,559 more. No Rust changed, so the engine file is the same. Live drawing surfaces going from the web to our galaxy: one, where
each level opened its own. **The page does not shrink from this.** What was held twice was elsewhere: next.

**The background workers share the page's files** (UR4c, in the same PR). Six workers held 4.3 MB of the 11.6: each was built
apart, with its own three.js, command list and logo sheet. Now each is one more way in to the page's own build
(`packages/shell/shared-workers.ts`), and `ui-contract`, `contracts` and `renderer` say in `package.json` that a file nobody
uses anything from can be left out. Page code: **11,561,079 bytes before, 7,215,933 after**, 4.3 MB or 38 parts in a hundred less.
What the first screen loads is much the same (GM 6.86 to 6.84 MB, players 5.10 to 4.90), in 28 and 22 files where it was 11 and 10.
`tests/ui/workers.mjs`, run by `shell.e2e`, starts each built worker and makes it answer; seen to fail with a shared file that
reaches for `document`. No large file is now in two places; the rest is the app's own code.

**Looked at**, in software (WebGL2, 900 by 700), in and out: project files `sse4/handover-screens/UR4b-screens/`.
`cluster.e2e.mjs` turns the wheel in to our galaxy, out to the web and back (its True part, so the PC's list) and passes in software.

**The web stays behind our galaxy in the Grand Zoom** (UR4d, after the first film on a real card: main 3237bbc1, RTX 4070, 4K, no
errors and no jumps, but the web was nearly gone by 6 s and the sky behind the galaxy black at 7 to 9 s). UR4a faded it by width to
hide its brightness wandering. The wandering was the web's meter reading light the level below had taken over, so what was left
dimmed; the meters now leave out what the picture leaves out, and the web is steady. It is whole to 1e23 m across, about half behind
our galaxy, and gone among its stars. Looked at in software from the web to 65 light years; pictures in `UR4b-screens/`.

**Traps**
- A file a worker imports must not touch `document` or `localStorage` as it loads: it may be in a file the page shares.
- In those three packages a file imported only for what it does on loading (`import "./x.ts"`) is left out of the build. Give it something to import.
- `renderer/src/index.ts` must not reach `recipes.ts`: Node's tests cannot load its JSON. The shell hands the recipe in.
- A view that starts by framing itself in an effect undoes where the wheel put its camera, when a child component makes the stage
  (child effects run first): Nearby frames itself only when the way of seeing it changes.
- A web read comes rough first. The crossing waits for the fine one (`reading`), or a sharp picture gives way to a blurred one.
- Escape goes up a level: a test that presses it to close a list has left the level.

**Not done.** Chart (a flip at the join, 18.2) and Wireframe do not cross yet: the wheel ends at the level's limits there. Players'
screens have no live Web, Galaxies nearby or Galaxy to put this in; they have the Grand Zoom. Galaxy to Local stars is UR5.
**Not looked at:** a real graphics card, WebGPU, a phone.

Fudges UR4b-level-joins and UR4b-readable-by-width.
