# LA3: a winged craft glides in, touches down and rolls to a stop

Before: a craft with wings was told "not worked out yet". Now it is flown the whole way.

- **What it needs**: level wings on both sides (`figures.rs` `wings`: a fin holds nothing up) and wheels. Their area and
  span are the drawn wings', the body's strip between them counted, unless a wing part says `lift_area_m2`. A hull part may
  carry its wheels folded away and its own tiles: `wheels_sink_m_s`, `wheels_speed_m_s`, `belly_heat_w_m2`.
- **Entry**: nose 40° up, belly to the wind (`sse.flight.belly_first`), steered as before (`sse.flight.level_lift`).
- **The glide** (`crates/sse-nav/src/glide.rs`): below the speed of sound it noses over. How steep it comes in follows from
  its drag (`wing_drag`) and how fast from its weight and the air (`wing_speed`). The gentlest approach it can still pull out
  of is found by trying them low over the ground.
- **The flare**: it pulls level once it sinks as fast as that height allows (`sse.flight.flare`), a third of its weight in
  extra lift. Nose angle from `wing_angle`.
- **The roll**: nose down over six seconds, then brakes; the air helps. The kernel asks the ground along the whole strip
  (`roll_slope_limit_deg`) in place of the site's own circle, or whether a deck is long enough.
- **The answer**: too thin an air says how fast it would touch and what its wheels take.
- **The film**: `RUNWAY_FILM` follows it to the touch, then watches it roll. `gliderNose` points it as the kernel flies it.
- **The wheels** (`roll-gear.ts`): any such craft folds out three legs, long enough that its tail clears the ground as it
  touches, and turns about the main pair as its nose comes down. Where they sit is a picture choice (fudge F-LA3-wheels).

Checked against figures the sums were not told (test `the_shuttle_glides_home_to_a_runway`):

| | Worked out | Real |
|---|---|---|
| Shuttle at 95 t, touchdown | 102 m/s (198 knots) | 195 to 205 knots (Crew Operations Manual OI-25, 4.3) |
| Shuttle, sink at the touch | 1.1 m/s | 3 ft/s aimed for (0.9 m/s) |
| Shuttle, approach | 14° | 18 to 20°: it kept speed in hand, which this does not |
| Buran at 82 t, touchdown | 95 m/s (341 km/h) | 280 to 360 km/h (buran-energia.com) |

On Mars both are told no: the wings hold them up only above about 375 m/s. On Titan they land at a crawl.

Owed: it does not turn to line up with a runway, it comes in
from the west; no wind across it. Left out (fudge F-LA3-wings).
