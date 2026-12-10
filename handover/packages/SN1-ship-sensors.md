# SN1: sensors on ships, seen through the view lenses

Thread "Give ships one design record", 7 Dec 2026, from Alex 18:49 (cmsg_01GfHXPYo5jriztTyorb19BH921NmfvCW1nsDen8bcckUs):
"We are using the same concept of sensors as we have on the views... align the existing sensors with them... Same with
traveller sensors - they are likely to be a combined sensor pack (all things) and a range (the traveller rule angle).
Both should be possible (allows clean imports of working constructs) and adds stuff into traveller pack."
Follows SD1 (PR 1076), which kept sensors out of the design record until they were real.

## What was wrong

- Sensors lived in three places that did not meet: `crates/sse-sense` (an instrument by wavelength span and method,
  used by fog), the Traveller pack's `sensors.kinds` (V3 starter-sf, each with an instrument), and the view band switch
  (`VIEW_BANDS` in ui-contract). Nothing said which lenses an instrument gives.
- A ship had no sensors at all: no part, no field on the ship record, nothing in `ship_sums`. `BandLimits.seat`
  (view-controls.ts) existed but nothing filled it.

## What it does now

- **One band table** in `packs/base-light` `sensing.view_bands` (ISO 21348:2007 solar irradiance ranges; ITU-R V.431
  for radio): X-ray, ultraviolet, visible, infrared, radio by span; a magnetometer is the Mag field.
  `sse_sense::ViewBands`, `base_view_bands()`, `bands_seen(&Sensor, &ViewBands)`: an instrument catches each band its
  span overlaps; a field instrument catches its mapped field and nothing else.
- **Ship record** (`sse_nav::Ship`) gains `sensors: Vec<SensorMount{kind, count}>`.
- **Sensor parts** (`packs/base-parts`, built by `scripts/build-base-parts.py`): `sensor-<kind>` parts of kind
  `sensor`, one per instrument kind in the palette's new `sensors.kinds`: the four from base-light today's fit
  (camera, infrared telescope, X-ray monitor, radio receiver), an ultraviolet telescope (GALEX), an imaging
  spectrometer (New Horizons Ralph) and a fluxgate magnetometer (Cassini MAG). A build's placed sensor parts become
  its record's `sensors` (`Totals.sensors`).
- **Traveller** (`scripts/build-traveller-pack.py`): five combined suites (basic, civilian, military, improved,
  advanced), each a list of the pack's instruments plus a Traveller range band and DM. The standard ships list their
  sensor kinds, so a working construct imports with its sensors.
- **`ship_sums`** answers `sensors` (each with label, count, instruments and their bands, range band and range when a
  pack gives them, or `why` for a kind no loaded pack describes) and `bands` (every lens, in the band switch's order).
  No sensors: neither key, so no claim.
- **UI**: `ShipSums.sensors/bands` types; `sensorLimits(sums)` gives `BandLimits.seat`; `sensorWords(sums)`. The ship
  builder's footer says what the build's sensors see.

## Check changed (Alex yes, 8 Dec 01:00)

`scripts/audit-matter.py` PROP_KEY no longer reads `noise_density` (a detector's noise per root hertz, sse-sense) as a
density of matter. Two new cases in `scripts/test-audit-matter.py`: a noise density passes; a real density beside it
still fails (seen red with the regex change removed). The `sensors` pack key is now read by the kernel (pack-contents
row, floor base-parts); the key table's "nothing reads" examples use `weapons` instead.

## New fields on widely built structs

`sse_nav::Ship.sensors` (serde default empty), `Totals.sensors` (a sensor part names its kind in the Yard's `does.sense`, `sse.part/1`),
`ShipParts.sensor_kinds`.

## Not done

- Player screens have no band switch yet, so a seat aboard the party's ship is not limited by it today. That waits on
  the crew-roles design (sensors officer), which Alex is holding; `sensorLimits` is the one call it makes.
- Scanning time and range (survey an area to a sharpness) is the same held design.
- Sensors on stations: the station sums take no sensor parts yet.

## Checks

- `cargo test -p sse-kernel ship_sums_tests` (two new tests: build parts, Traveller suite and standard ship);
  `sse-sense` band test; `packages/ui-contract/test/ship-sensors.test.ts` (limits grey X-ray and radio for a
  camera plus magnetometer ship; no sensors leaves the switch unlimited).
- Pack generators' `--check` pass. The Traveller builder now carries SD3's `replaces` lines (the pack on main had them
  by hand, so its `--check` failed on main). Golden moved: `tests/golden/traveller-codes.json` (the pack's own hash
  only).
