# GV2: driving a ground vehicle by hand

Thread "Add drivable ground vehicles", 27 and 28 Dec 2026. Alex's words: decisions, 2026-12-27-ground-vehicles.

## Done

- What a vehicle can do is worked out in four blocks (`sse.drive.wheel_sinkage`, `wheel_grip`, `slope_and_turn`, `top_speed`),
  joined in the flow `sse.base.ground-drive`, which starts at `picture.drawn`: how deep it sinks, the slope it climbs and the one that tips it, how
  hard it turns and stops, its top speed and the energy each metre takes. It reads the vehicle's mass, wheels and motors, and the
  world's gravity, air and ground. Nothing is assumed from Earth or the Moon. Written by `scripts/build-drive-blocks.py`.
- What the ground does under a wheel is a `wheels` group on four rows of the sheet (`scripts/build-base-reference.py`).
- A design says what it can do through figures on its parts: `drive_w`, `geared_m_s`, `efficiency` on a wheel; `load_t`,
  `turn_radius_m`, `store_j` anywhere. A vehicle without them is scenery and says why.
- Check against Apollo: the rover comes out climbing 21 degrees and sinking 1.8 cm, against 20 to 23 degrees and a centimetre or two reported.
- The motion between those limits is `packages/renderer/src/drive.ts`, for the hand on the keys: it bounds in low gravity because
  its springs and its weight say so. It may differ from screen to screen, and only the path it leaves is kept.
- Walls, hulls, legs and pads stop it (`inTheWay`), by their drawn shapes; what is high enough it passes under.
- A drive is one piece of the vehicle's log: `landed`, with `drove` (seconds, latitude, longitude; at most 1,024 points) and
  `drove_mj`. The kernel says where along it the vehicle is at any date, so it can be watched again and players see it.
- This overrides "players never hand-pilot" for ground vehicles only.
- Its range counts only the wheels' work: 180 km for Apollo's rover, twice what it was planned for, as its electronics, its
  slopes and the margin kept are left out.

## Seen

In the app: the rover on the Moon in Wireframe and True (sets off, steers, brakes, leaves the ground over a rise, stops against
a parked rover, backs away), the carrier on Earth in Chart with a player's screen following. Pictures: project files
`sse4/handover-screens/GV2-screens/`. The browser test is in `tests/ui/landing-table.e2e.mjs`.

## Not here

- Tracks are GV2b (GV2b-wheel-tracks.md). Wheels do not yet turn or steer in the picture.
- It drives within the 1.9 km of ground made round a landing. Further means taking off and landing again.
- A pack's own craft (LRV-1) can be driven, but the drive is not kept, since its history is the pack's.

## Beside it

"Here on this day" now comes down about 30 m clear of what was picked, by its size (it was 220 m whatever it was), and the
touchdown keeps off anything standing there. Once down one looks at it, up or down its slope. Something whose size cannot be read keeps 220 m.

## Small flyers, for later (GV3)

- A jetpack is the cheapest: thrust, mass, fuel and gravity have blocks already.
- A drone needs a rotor's lift from the air's density; an ornithopter a flapping wing's, which no block gives.
- All three need a height in the path the record keeps, which is on the ground today.

A new thing is put down 60 m ahead, or nearer where that would be on the craft one came in (`putAhead` in `held-here.ts`): after a landing
one stands about 66 m off, looking at the lander, and a vehicle put down there met its legs as it drove off.
