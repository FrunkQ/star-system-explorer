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

## Which way round it is held

The card has a "Turned" choice: as it comes, a quarter, half or three quarters round. Beside a carrier that turns about the way its door faces, the choice starts at the one that brings the held craft's middle nearest that line (`steadiestWay` in `packages/renderer/src/berth.ts`). Tried in the app with the Hail Mary fan pack: her side door is found where her crew section has swung it, Blip-A is offered half round, and the two turn side by side 3.45 times a minute with 1.02 g in her crew rooms, as she has alone, and under a thousandth of a g aboard Blip-A (picture 5). Their middles of weight stand 1.7 m apart across the axle, which is how far her door is off her own middle.

What is felt aboard each of a pair is told in its crew room farthest from the line they turn about (`rooms_m` on each end, measured from the build by `lineEnd`), or at its middle of weight when it has no rooms. The pull on the line and the turn itself still go by the middles of weight.

Apollo and its lunar module (spaceflight parts pack) join nose to nose and are drawn so (picture 4), with the `everyPart` change from HC10, which comes in with that package and is not copied here. They have no doors in the pack yet, so a side is offered first and "Nose" has to be chosen on both.

## Dates near the age of a universe (27 Dec 2026, while joining the ship work)

A craft coming in and a pair on a line were worked out from the date as a double, which steps 64 s at a time at a universe's age, so they moved in jumps there. Both now count seconds from their own start (`crates/sse-nav/src/pair.rs`, `crates/sse-trigger/src/stand.rs`), with a test at that age. Two lines of `tests/golden/areas/compound.jsonl` moved on purpose: a craft on its way in, by less than a hundredth of a millimetre, the rounding the old way made even at the campaign's young date there.

The record rounded a line's dates too: a number that reaches a fact by way of JSON is a double. `line_fact` in `crates/sse-kernel/src/flights.rs` puts them in as whole seconds, with a test at a universe's age (found by the ship-destroying thread). `tests/golden/time.json` moved on purpose: only its manifest, the fingerprint of the physics blocks in force, since the joined ship work adds blocks.

## After the merge: three red tests on the PC's graphics card (28 Dec 2026)

`cluster`, `foam` and `travelogue-play` failed twice each on the merged head. None came from ships.

- **Neighbours without their faces.** Discs became more compact with AM2 (PR 1404), so the neighbourhood's widest fell
  just under the size that gets a picture. The Readable factor there is 30 (was 20), and the chip says so.
- **Memory a sliver at a time.** The kernel's allocator asked the browser for 64 KiB at a time, about 4 ms an ask. The
  galaxies nearby keep 250 MiB: 4,000 asks. It now asks for 16 MiB or an eighth of what is in use
  (`crates/sse-wasm/src/room.rs`). That sum goes from 22 s to 15 s alone in Node; every sum that keeps much gains.
- **Dust binned too finely.** A galaxy whose thin gas lies far out has a few clouds wider than a hundred of the bins they
  were sorted into. Each cloud now goes in a grid as wide as its reach (`dustOf`, `galaxy-light.ts`). Every galaxy tried
  (18) is drawn the same to the last bit; three layings took 43 s of the page's time in the browser before.

Getting the Grand Zoom ready from the cosmic web, on a cloud machine with no graphics card: 234 s before, 183 s after,
about 80 s of it kernel sums. Before AM2 the same galaxy sum was already 19 s, so there is more to win in the galaxies'
own history. PR 1423 speeds up the web's share.

## Let go between the stars (28 Dec 2026, with VS1 in)

`release_construct` on a carrier between the stars used to copy its whole leg, so the craft let go braked and arrived with
it. It now drifts on: an `Adrift` piece from the carrier's place, at the speed it had then and its own push
(`between_stars`, `on_release` in `flights.rs`). From there it can be given burns of its own (YD16). The carrier's flight is
not touched. Faster than light, or on a leg with no places, it goes along as before, and a note says so.

Not seen on screen yet. The few metres between two craft are lost in a place told in parsecs, so a close view of them
parting there needs the picture to keep that offset itself.

## The world beside a ship, there on arrival (29 Dec 2026)

Going beside a ship over Mars showed Mars as a plain grey-blue ball for the first seconds (about five on a cloud machine
with no graphics card, and still there a second and a half in on the PC). Its face was first asked for on arrival. The
ship postcard came out right, since a postcard waits for its picture, so no test saw it.

- The ship's card now asks for the quick face of the world the ship is over while the card is open (`under` in
  `BodyCard.svelte`, through `readRoughWorld`), as a world's own card does for itself. Someone who presses at once can
  still see the plain ball until that face comes.
- "See it in orbit" carries `data-world-read` once the face is in.
- The system picture puts on every face already read before it asks the kernel anything (`SystemPicture.svelte`), so the
  first picture beside the ship has it however busy the kernel is.
- `ship-postcard.e2e.mjs` (PC) now waits for Mars to have been read, goes beside the ship, and asks that the first picture
  there has Mars's face and that Mars is redder than it is blue. No time limit in it; with the mend taken out it fails. `attach-ships.e2e.mjs` (online) waits for `data-world-read`.
