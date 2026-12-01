# RW17 part 4: every world turns to its real face by date

Thread "Turn every world to its real face by date", 1 Dec 2026. Asked for by the photo-match work (reference postcards
re-shot from their parameters, Alex 1 Dec 13:42): a dated photograph can only be matched if the world drawn at that
date shows the face the camera saw. Two gaps: only Earth turned by date, and the Solar System never opened on a 1968
date (Earthrise).

## Why only Earth turned

The pipeline was whole (kernel `orbits_at` gives `at[].axes`, the shell carries them into the scene, the system view
turns the globe by them, RW17 part 3), but `motion::axes` knew one model, Earth's. Every other world drew with its
pole from its tilt alone and no turn at all, so its face was whatever the texture's longitude 0 happened to be.

## Why 1968 never opened

Not a date limit. `packages/shell/src/object-menu.ts` swallows the click that follows a touch-and-hold, timed with
`Date.now() < heldUntil` and `heldUntil = 0` meaning "never". With the device clock before 1 January 1970, `Date.now()`
is negative, so every click on the page was swallowed: the start sheet's doors, "Go to the chart", everything. The
photo shooter pins the device clock to the photograph's date, so every pre-1970 shot failed. Fixed by timing the
guard on `performance.now()` (a page's own clock, never a date) with `-Infinity` as "never". The leap-second list now
starts at 1972 (TAI - UTC = 10 s), so dates before J2000 land on the right second; before 1972 the 10 s is used
(fudge RW-utc-before-1972).

## One rule for every orbiting world (`orbits.rs` `spin_of`, `axes_at`)

Read off the body's record, in this order:

1. **A held spin model** (`spin.model`): `earth-orientation` (IERS 2010, as before) or `iau-wgccre:<id>`, the
   published rotation elements of the IAU working group (pole RA and Dec, prime meridian W, with their periodic
   terms), in `packs/base-sol/motion/iau-wgccre.json`, read by `sse_time::spin`. Reply `spin: "measured"`.
2. **The tides' lock**, for a body with no day of its own: the locking-time block `sse.tides.locking_time` (with its
   settings in force, so an edit to Q or k2 reaches the picture) against `system.age`; its first spin is its own
   `body.initial_spin_rate`, else its break-up spin sqrt(G m / R^3): the fastest it could have turned, so the longest
   locking time, and a world called locked is locked from any start (the climate's lock starts from the surface pack's
   10 h instead; reading that here would be a new side door to shipped settings, and the bound needs no number). Longitude 0 faces
   the host's mean direction (mean anomaly), so an eccentric orbit shows its libration. Reply `spin: "locked"`.
3. **Its own day and tilt** (`body.rotation_period`, `body.obliquity`, optional `body.prime_meridian`): the axis tipped
   from the orbit's pole toward its ascending node (fudge RW-spin-tilt-way). Reply `spin: "day"`.

A held model wins, except for a locked moon whose place is drawn rather than measured (every moon but ours, until
their series exist): a dated face on an invented place would turn it away from its planet, so the lock turns it
instead (fudge RW-spin-drawn-moons). A world with none of these (no day, not locked) is not turned, as before.

base-sol names a model for every world the table holds (planets, Pluto, Ceres, the Moon and the large moons;
`scripts/build-base-sol.py` `SPIN`).

## Screens

- **System view** (2D True and 3D): already turned by `axes`; now every world arrives with them.
- **Land on a world**: the star's hour and declination come from the same axes and the star's direction
  (`sunFromAxes`), so the ground and the globe agree with the dated face; the old `sunAt` (its own spin from time 0)
  stays for a world the kernel does not turn.
- Not changed: Sizes (the lineup turns its worlds side by side at a common pace by choice, not by date).

## Checks (all absolute)

- `sse-time` `spin_tests`: every entry's axes square at any date; the table's own Earth agrees with the IERS Earth
  model within 0.5 degree (the frame: ICRF pole, W from the node, the turn to the ecliptic); a term on an unknown angle
  is refused.
- `sse-kernel` `faces_tests`, through `orbits_at` on base-sol as the door enters it:
  - every planet, Pluto, Ceres and the Moon `measured`; Io, Europa, Ganymede, Callisto, Titan, Iapetus, Triton,
    Charon, Phobos and Miranda `locked`;
  - the Moon keeps Earth within its librations (8.5 degrees in longitude, 7.5 in latitude) for 30 days of January
    2026, and the point wanders over 4 degrees (libration, not a face glued to Earth);
  - Io keeps Jupiter within 0.6 degree;
  - each modelled planet's axis sits its NSSDCA obliquity from its VSOP87 orbit within 0.5 degree and turns at its
    NSSDCA day within 0.2% (Neptune 1%: Karkoschka's 15.966 h in the elements against Voyager's 16.11 h in the
    record). Pluto's and Ceres's tilts are not checked: their records give no inclination or node, so their drawn
    orbits lie in the ecliptic;
  - a generated world turns by its day and tilt; its close moon is locked (libration within 2e); a far moon is not.
- `tests/ui/earth-spin.e2e.mjs` (now in CI): Sol on 26 Nov 2026 in True, Earth's Greenwich where GMST puts it and
  Mars, the Moon, Jupiter, Io, Saturn, Titan and Pluto turned; then Sol on 24 Dec 1968 opens and is turned.
- `packages/renderer/test/surface-sun.test.ts`: the hour and declination from the axes.

## Seen red

- `faces_tests` with `axes_at` returning only the model (the old rule): every `locked` and `day` assertion fails.
- The 1968 e2e on main: the door never opens (`[data-motion]` never appears; the start sheet stays).

## Not done

- The planets', the Moon's and Pluto's elements match astronomy-engine 2.1.19's transcription of the 2015 report figure
  for figure (Mars moved from the 2009 to the 2015 elements to match). The other moons, Charon and Ceres are typed from
  memory and unverified (docs/citations/real-catalogues.md section 7); most are turned by the lock for now anyway.
  Read the report itself, or NAIF's pck00011, when a machine can reach them.
- Pluto and Charon: Pluto turns by its elements, Charon by the lock round a drawn place, so Pluto's face toward
  Charon is not yet held (they are mutually locked). Follows once Charon's place is measured.
- What could not be seen drawn: the cloud browser draws True (WebGL2), but the match shooter's camera for Mars on
  2003-08-27 looks at the night side, not from Earth, so no face can be judged from it; the faces were checked by the
  numbers and the `data-turned` readout, not by eye. An eyeball on AC-ProArt: Mars on 2003-08-27 (Hubble's close approach) should show
  Syrtis Major where the photo has it.
