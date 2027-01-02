# DS2: the drop ships are Ram

Alex, 1 and 2 Jan 2027. The Kittiwake (base parts, 37 m) and the Dunlin (starship parts, 17 m) keep their ids, names and
flight, and have a new body. Three designs were drawn; Alex chose this one alone ("its a brutal looking beast. I love it"),
as the other two "onky have nose jobs". It is our own shape: no film's ship was copied.

## What was asked and where it is

| Alex | What was built |
|---|---|
| "chunkier, more industrial and angry looking" | One flat-sided hull with raised armour, a blunt chin, a brow over the windows: `scripts/drop_ship.py` |
| "an obvious docking port on the top and bottom" | Two real ports on the cabin, one size on any ship. The belly one draws up behind the tiles for entry and landing |
| "engines are attached" | Each pod turns in a knuckle between two arm plates, and is held there in every state and between them |
| "one would fire up and one will fire down, and the other side will do the opposite" | State `space`: each pod leans 15 degrees, so no flame meets the pod behind and the four pushes add up to one straight ahead |
| Landing gear from the engine section, "extending out to the side" | `engine-leg`: two rods on each casing and a shoe on each side of the nozzle. The belly tiles have no doors in them |
| "the back would just be a big door", "the lower legs could lower to lower its rear so the door is the ramp" | The hold is at the stern with the general door (`doors.ts`) in its end. State `unloading`: after legs drawn in, forward legs out, the ramp on the ground |
| "great on uneven ground those extendible legs" | Each leg reaches its own length and keeps the ship level while it can |
| "The front jets need to go further forward for better CoB?" | The weight of every part was added up: the engines' middle is 8.19 m from the Dunlin's stern, its weight 7.7 to 9.1 m, full to empty. Before, the engines were at 6.2 and the weight at 8.0 to 10.2 |
| "the docking port is aligned with the metamorphosis" | `meetingWay` in `berth.ts`, for any two ships |

## General pieces, for any ship

- **Doors in flat-sided hulls.** A part drawn from `solids` takes a door in its nose or stern if its first body is its whole
  skin. `falls_deg` on a ramp carries it on below level. It is built shut and the ship's states open it.
- **Driven legs.** Legs that slide straight down and have poses both longer and shorter than how the ship stands keep it
  level (`levels` in `lander-rest.ts`). The Dunlin's reach 0.53 m in and 0.23 m out: level on up to about 5 degrees.
  A craft without such poses rests as it did.
- **Two doors that meet.** Held nose forward, the Dunlin's stern would rest on the Metamorphosis's crew ball and keep the doors
  3.7 m apart. A held ship is now turned nose to tail, or across, when that lets the doors touch. It slides straight out.
- **Shipyard.** Sliders for a part slid back along what it stands on, and for how far a ramp drops. The app's own craft
  (Kittiwake, Turnstone, Fulmar, Shearwater and the rest) open from "Example ships".
- `scripts/trailer/craft-in-place.mjs` takes `"on"`, a craft held by another.

## Flight

The Dunlin is 21.28 t with 8.83 t of hydrogen (was 19.78 and 8.07): its cabin is a little longer, so its tank was made longer
to match. The test flies it: it lands on a world like Earth at 2.2 m/s, under its heat limit, and leaves with 10.3 km/s where
10.1 is needed. The Kittiwake's `lander` figures are as they were.

By its parts the Kittiwake weighs 60.1 t empty. It was 47.8 t, with the hold "not known". The hold now has a weight (6.2 t, the
Dunlin's hold grown by area), which stands for the frame and all that is fixed to it: plates, ducts, engine arms, ports. The
first push counted those again as shells and made it 84.9 t; the `hanging-line` area's recorded answers caught that, and were
recorded afresh at the new weight. The rest of the growth is a bigger cabin and nose. Its stated 37 t is still well under what
its parts add up to, as before.

## Traps

- A kept craft with no state is drawn in its first one, so `space` comes first. `bellyShip` finds `landed` and `entry` by id.
- Weight is tight: a longer cabin costs 117 kg for each cubic metre, and a tonne more stops it leaving Earth.
- A slide's poses must be 0 or more in the kernel. A hinge's may be below.
- A part of kind "legs" on a hull turns to face its clock, so `clock_deg` 90 keeps its own axes.
- A port is one size whatever the ship: a part at another size needs its own points (`light-drop-cabin`).

## Checks

`starship-packs.test.ts` (held engines, balanced pushes, feet, ports), `belly-lander.test.ts` (level on a slope, the ramp on
the ground), `berth.test.ts`, `starship_packs.rs`, `doors.e2e.mjs`, `attach-ships.e2e.mjs`.

## Owed

- The ramp lowered on a ship that stands on the ground: the ground view draws `landed` only.
- A look on a real graphics card.
- A shape editor in the Shipyard is on the project's list as its own piece.
