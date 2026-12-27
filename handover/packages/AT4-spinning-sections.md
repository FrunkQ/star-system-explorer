# AT4: spinning sections

Thread "Attach and detach ships on screen", 27 Dec 2026. Follows AT3.

Alex, 27 Dec: "The USS Bradform and phoenix spin?"; "i think you can have spinning sections - and set them by g - if not we need that
feature eSILY availabkle".

## Built

- **A state's `sections`** (`crates/sse-nav/src/states.rs`): `{"parts": ["arm-1", "arm-2"], "spin": {"felt_g": 0.38}}`. The parts turn, each
  with what is clipped to it, about the line of the part the first is clipped to (or `axis`), while the rest of the ship stays still or turns
  with the state's own `spin`. An axis the other way round turns them the other way.
- **Set by weight or by rate**, for a section and for the whole ship: `felt_g` or `rpm`. The rate for a weight is a station's law,
  `sse.station.spin_rate`; the weight for a rate is `sse.ship.spin_gravity`. No new block.
- **Each crew room at its own floor.** The builder measures how far out each room reaches from the line it turns about (`withFloors`,
  `floors_m`), so a lounge at the hub is not given the wheel's weight. A `radius_m` a design states still wins for rooms not measured.
- **What is carried.** A part on the ship's side takes all that hangs on it. A part in the ship's own line (a drum between two hulls) turns
  with what is on its sides, and the hull that goes on from its ends stays still. Kernel `carried` and renderer `carriedBy` keep the same rule.
- **What is left over.** The sums say how much of the sections' turning is not cancelled (`turning_left`, from the block
  `sse.ship.join_momentum`): none for two wheels going opposite ways.
- **Shipyard, States tab** (`SpinRow.svelte`): press a part, "Spin", then type the weight at the floor or the turns a minute, or press Moon,
  Mars or Earth. Over the comfortable rate it says so.
- **Drawn turning** in the Shipyard, on a craft's card and beside its world in True, lamps and shadows with it.

## Not done, and known

- Fudge row F-AT4-start-up: the push on the hull as a section starts is said, not applied to where the ship points.
- A door on a turning section is not offered for docking.
- Ships are not drawn in the players' 3D view at all yet; the card's picture there shows the turning.

## Side by side on one axle (Alex's film clips, 27 Dec 16:23)

Two craft can turn like two wheels on one axle: berth the second one off along the line the first turns about, and it comes straight in,
in step, each turning about its own middle. What joins them carries nothing, and line let out along the axle changes neither turn. The pair
sums used to take the whole way between them as going round (`sse-nav/src/pair.rs` `round_m`).
