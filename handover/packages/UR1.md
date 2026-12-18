# UR1: Light, finished (one render engine design, track UR)

Alex accepted the one render engine design on 18 Dec 2026 ("1-5 yes. 6 hold for now"). UR1 makes the light-cloud
module (V9w4) the one Light mechanism: physical units, shaped emitters, per-emitter weight, the point fall-back with
equal flux, ids. Carried with the web's follow-ups from V9w5's PC shots.

## What it does

- **Shaped emitters** (`gpu-light-cloud.ts`, `LightCloud.shape`): an emitter can carry a covariance (xx yy zz xy xz yz),
  so it is a needle, a disc or any ellipsoid. The vertex stage projects it onto the picture (its parts along the view's
  right and up), takes the ellipse's axes and turn in closed form, and draws the sprite that size and way round. Its
  middle is the whole light over 2π √det of the seen covariance, so the light is the same from every side: down a
  needle's length a small bright spot, from the side a long faint streak. Axes under a pixel are drawn a pixel wide
  with their light kept, as before. No shape: round, as before, on the cheaper path.
- **The web's glow is shaped as its matter is** (`web-light.ts`, `webParcelPlaces` with `scatter: false`): each parcel
  is the second moment of its starting cell as the Zel'dovich step deformed it, (c²/12) D Dᵀ, plus a floor of 0.18 of
  the cell in quadrature (the smoothing before the step). This replaces the round glow a third of the room's side
  (which was the same width on average: c/√12 = 0.29 c). The strips are the matter's own shape; no light was added.
  Fudge row "web light: the light below the floor" updated.
- **Life coloured by safety** (`web-lenses.ts`): orange where supernovae leave few planets safe, green where they leave
  nearly all; the faint glow takes the safety of the listed galaxies within 4 Mpc (galactic conformity: Weinmann et
  al. 2006, Kauffmann et al. 2013). Fudge row "web lens: where life is likelier" updated.
- **Camera bar**: with the long-exposure note showing, the postcard's words (shown on hover or focus over the quiet
  pill) go above the note instead of over it.

## Not done here

- Absorbing emitters (dust) and drawing at reduced resolution: with UR2, where the galaxy needs them.
- The camera bar on the web view sits partly past the picture's right edge, over the side panel: a layout matter for
  the unified frame round the view (track UF).
- Frame cost of shaped emitters on the RTX 4070: the PC GPU check runs the web; no frame rate logged yet.

## Checks

- renderer `web-light-shape.test.ts` (new): a grid squeezed along x gives each parcel a disc, a 25th the variance
  along x, c²/12 on the others, the floor added, the width for the sum the geometric mean. `web-light.test.ts`: an
  undeformed grid gives equal round glows (was: widths from `room`). `web-lenses.test.ts`: Life draws the quiet giant
  safe and the busy dwarf unsafe; shapes carried through the lenses.
- e2e `foam.e2e.mjs` green in Chromium (software GPU).
- No kernel change, no golden change. Screens: project files `sse4/handover-screens/UR1-screens/`.
