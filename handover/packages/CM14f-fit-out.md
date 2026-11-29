# CM14f: fit-out, part 1

Builder thread, 29 Nov 2026. Alex 29 Nov 02:17: fit-out (high-g couches, sensors, shields, weapons) is done on the ship designer. The ship flight design section 10A lists what a journey reads from a ship; this supplies the crew fittings and the shielding.

## What it does
- **Fit out tab** in the builder's inspector, beside Selected, Build tree and Paint and name.
- **Crew aboard and crew fittings**, each by count: seat, reclined couch, liquid couch, sleep berth (palette `fittings`, `scripts/build-base-parts.py` FITTINGS; ui-contract `Fitting`). The recipe keeps `fittings` by id. Crew without a seat or couch is said, never refused. The liquid couch says Alex's "about 10 g" as his and unverified (ship flight design question 18). The g each lets a person take is the crew limits' to read (TV17); fittings carry no mass until one is cited.
- **Radiation shielding**, a slider in aluminium-equivalent g/cm2 (recipe `shield_g_cm2`). `buildTotals` weighs it as areal mass times the outer shell of every crew room (`shapeArea`, ends included, so a room clipped to another errs heavy), adds it to the dry mass, and says how (`shield_said`). `buildRecord` carries `shield_g_cm2`, which NAV's ship reads for the dose along a route.
- **Sensors and comms** fitted (dish parts) are listed with their aperture; **weapons** are said as still to come.

## Checks
Renderer test: the 4 m can's 40 pi m2 shell at 10 g/cm2 is 12.566 t, added to the dry mass and carried in the record; seen red with the mass add removed. Browser test (desk and phone): crew 3 with two liquid couches says one has no seat; 10 g/cm2 says 12.6 t. Pictures: `sse4/handover-screens/CM14f-screens/fit-out-desk.png` and `-phone.png`.

## Next (part 2)
Weapons as parts carrying their beam, burst or projectile figures (ui-contract `RangeWeapon`), their power load against the ship's power, and range rings against a stock target; fitting masses when cited; the crew limits reading the fittings (TV17).
