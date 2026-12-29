# GV1: ground vehicles, and two to start with

Thread "Add drivable ground vehicles", 27 Dec 2026. Alex's words: decisions, 2026-12-27-ground-vehicles.

## Done

- `vehicle` is a kind of construct beside ship, station and site. A design's `vehicle.moves` is one of `rolls`, `flies_on_air`,
  `flies_on_thrust`. It is the only thing a vehicle must say: how well it moves follows from its parts and its world.
- Three or more parts whose `shape.look` is `wheel`, with nothing lower than they reach, make a thing stand on its wheels
  (`wheelsOf`, `onWheels`): it settles onto the ground under each, leans with it, faces the way it was put, and its headlamps
  look ahead. No list of vehicles: Lunokhod, Spirit and the like stand this way too.
- Apollo's rover, from NASA TR R-401 and two mission photographs: `scripts/spaceflight/rover.py`. The three are parked where
  Apollo 15, 16 and 17 left them, from the hour each was parked, at the end of the logs they already had (LRV-1 to LRV-3). The places are NASA's from orbit, read at second hand; the
  table itself could not be reached from here. Which way each faces is not recorded, so none is claimed.
- The armoured carrier: 8 m, 12 crew, eight wheels, a machine gun and a light mortar. The parts are general (starship parts pack),
  the design is in the Mothership ships pack, the shape is our own. Its weight is ours.
- Something put down on a still, airless world was drawn only at the next step taken: the picture now draws again when what
  stands there changes.
- "Put something here" lists ground vehicles first when a world is under them, asks which way one faces, and never offers one
  round a star.

## Seen

Both stand on the Moon in the app, in True, on a slope of 24 degrees. Pictures: project files `sse4/handover-screens/GV1-screens/`.

## Not here

Driving, its physics, and wheel tracks: GV2. Small flyers: after that.
