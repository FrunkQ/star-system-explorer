# UR3g: several exposures in one picture

Alex, 23 Dec 2026: the dwarf galaxies and streams round a galaxy did not show; "a composite photo with centre at lower
exposure so we can see a galaxy with dwarf galaxies and streams"; "a dynamic exposure lens that shows the range"; "maybe 3
exposures - each designed to show host galaxy, dwarf galaxies and stellar streams"; "have a popup on exposure showing each
exposure setting used and on what".

- **Camera mode "Multi-exposure"** (`CameraMode` `multi`), offered only where a view says it draws it (`ViewControlsSpec.multi`:
  the Galaxy), in True and visible light. Elsewhere a kept choice of it draws as Auto. The camera sets every exposure.
- **Three light clouds, one frame.** `galaxyLightCloud` puts the companions, then the streams and shells, after the galaxy's own
  emitters (`own`, `apart`). Galaxy3D draws each run as a light cloud with its own `scale`; the finish is not changed.
  `multi-exposure.ts` holds the sums. The galaxy is metered as if it filled the picture, so it does not burn out from far off.
- **It says so.** The bar reads "Composite photo · 3 exposures"; its Exposures box lists each with shutter, iris, ISO and how
  much longer than the galaxy's (`exposureRows`). About this picture says the same. A kind too thin to show even at the
  longest exposure is left out of the list.
- On a phone the box lies over the dials, so the picture stays in sight.
- Picking it draws the camera back to 40 scale lengths, unless it is further off; a postcard keeps its own framing.

- **Each can be switched off** (Alex: "toggle them by clicking on them to just see the main galaxy"). Everything is on to
  start, so people learn it is there; the note then reads "2 of 3 exposures". Kept with the view and in a postcard (`hidden`).
- **The telescope each needs** (Alex: "show the telescope needed - its kinda cool"): `mirrorFor`, photon counting against a
  dark sky over one night, in words people know ("one like Hubble's"). It is the least that could do it: scattered light is
  not counted.

Also fixed: any change of the view (the HUD, a lens) put the galaxy's camera back at its start.

Next, not here: the same for a bright star and its planets (Alex, same day); any view turns the mode on with `multi`.

Tried and dropped: a circle held at the ordinary exposure with everything outside it exposed longer (Alex's first idea). It
cut the ends off the disc, and could not show a stream crossing it.

**No streams yet.** Of 110 galaxies above 1e9 Msun none has over 1e6 Msun in streams or shells: the kernel counts them as
mixed after one turn of the orbit (`remains.rs`). The stream exposure was checked on made-up test data only. When streams
come they should be drawn as strewn stars, not smooth tubes (target: `UR3g-screens/target/`).
