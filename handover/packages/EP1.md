# EP1: a giant's eddy power from Cassini's measurement

Design: `handover/design/SSE4-jet-barriers-design.md`, question 2. The coordinator's call (1 Dec, routine change) was yes, as its own package after JB2, so its effect shows on its own. Status row: `handover/status/true-air.md`.

## What changed

- `sse.weather.eddy_power`'s efficiency η went from 0.0068 to 0.0022, and the block is now version 1.1.0.
  - The old figure was fitted in WS2 so Jupiter's eddies at band width ran at 17 m/s. It gave 2.3e-5 W/kg.
  - The new one is set from Galperin et al. 2014 (doi:10.1016/j.icarus.2013.08.030): Jupiter's eddy power from Cassini's cloud winds is 0.5 to 1.0e-5 W/kg. Taking the middle, 0.75e-5, over Jupiter's heat out (13.655 W/m²), gravity and 1 bar layer gives η = 0.0022, which is 7.45e-6 W/kg.
  - It is still one efficiency for every giant, but it now comes from a measured number instead of a picture's speed.
- The WS2 test now pins Jupiter's eddy power inside the measured range, as an absolute check. It fails at the old efficiency. Speeds at band width follow the cube-root law: Jupiter's are about 11.7 m/s (they were 17) and Saturn's about 5.5 m/s (they were 8).

## Effects

Measured on the same main (dbe3e2c0) with only the efficiency changed:

| | before (η 0.0068) | after (η 0.0022) |
|---|---|---|
| Jupiter's eddy power | 2.30e-5 W/kg | 7.45e-6 W/kg |
| Jupiter's eddies drawn on day 1000 (5-day span) | 4,203 | 3,566 |
| Jupiter's cloud life (renewal) | 64.5 days | 64.5 days (unchanged: no eddy term in `renewal_s`) |
| JB1 parcels (32), with the hold: crossed an eastward jet | 0.00% | 0.00% |
| The same eddies with no hold: crossed | 17.3% | 6.1% |
| JB1 parcels: colour kept at 15 to 30° | 0.909 | 0.970 |
| Heat ×100: crossed | 35.5% | 14.5% |

- Jupiter's cloud life was 32.1 days in JB1's runs. It is 64.5 days on main because of P1 (37be3b55, the decks condensed from the air's mix), which landed between JB1's runs and this package. It is not EP1's doing.
- Core goldens (`tests/golden/contract.jsonl`) are unchanged. The area digests in `weather-giants.json` and the carry fixture move.
- Caveat (coordinator, 1 Dec): the catalogued giants have no heat of their own in the app today, so their eddies run on absorbed sunlight alone until the gallery thread's fix lands. The fixture worlds above carry their own heat.
