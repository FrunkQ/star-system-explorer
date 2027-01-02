# DK1: doors craft can dock or park inside

Thread "Add doors craft can dock inside", 31 Dec 2026.

Alex, 31 Dec: "if  not create an open garage or have it changeable - ships can do it"; "and ships have panels that can open and close but
some ships may dock inside a door. So same general purpose tool - able to be reused in any ship design simpley in teh UI".

## Built

- **One record, on any part with room in it**: `door: {side, long_m, across_m, opens, floor?}` on a built part, and `shut?` for how it is
  built (`packages/renderer/src/doors.ts`). Six sides; two leaves, two that slide, or a ramp. `floor: "stern"` is a part that stands on its
  end, a building or a rocket on its tail, whose door starts at that floor.
- **No second kind of door.** `placeBuild` draws the part hollow with the opening cut, and lays each leaf as a placed part with its own
  `motion`. So ship states, timed changes, the State row on a card, the hit warning and True all work as they did. A leaf goes by the pose
  its part has in the state (`open`, `shut`). Leaves are never in the recipe: a leaf is the wall it closes, so no mass or figure changes.
- **Whether a craft fits is measured** (`inside.ts`): every corner of its own build as it stands, against the planes of the opening and of
  the room. The ways round are tried and the best kept. It goes in; or it goes through the door and stands out of it by so much; or it is
  too big, the card says what it wants and what the door is, and it is held outside. Never refused. A room takes as many as fit, each
  clear of the rest and able to come straight in.
- **The card**: an open door the craft fits through is offered first. The kernel takes the place `inside` with the measured berth, and no
  longer says the fit is unchecked when it was.
- **Shipyard**: "Add a door" on the Selected tab. A ship with no states gets "Doors open" and "Doors shut"; one with states gets one more.
- **Ready examples** (base parts; also to be put in a world): Gannet hangar ship with a skiff inside, Eider freighter with a cargo bay,
  Rover garage with a buggy half inside. Dunnock skiff to dock. New part: "bay, four flat sides".
- **A base's garage has the same door** (1 Jan 2027, after PR 1557). `gateDoor` in `room-pieces.ts` gives the gate as one leaf and the
  room behind it; `placeBuild` hangs it as any other leaf, so a state, the Shipyard, the floor plan's button and "Inside" all work on it.
  The room is always drawn hollow. `shut` on the room, which replaces `gate_up`, is shut when missing (Alex, 31 Dec 19:10, by way of the
  vehicles thread: shut, with the vehicle right inside, and the GM chooses). Parking reads the same opening; it used to work out its own,
  and thought a dome's gate 4.0 m wide where it is 2.6 m.
- **"Swings up"** is a fourth way for any door to open: one leaf that swings out and up, and stands over the way in.
- `shapeVolume` counts flat sides: a body's radius is to its flats, so it holds more than a round one. It only checks stated volumes and
  scales a stretched part's by a ratio, so no figure moved.

## Not done

- Letting a craft go with the door shut is not stopped or remarked on. A shut door on a craft that stands out of it is only said.
- A part with a real shape of its own (`form`, `solids`: the historic craft, the armoured hulls) takes no door yet.
- The Shipyard's Cutaway does not cut a part with a door. A leaf in a curved wall that swings about its end edge is drawn in ten flat steps.
- Running lights on top of the ship fall inside an open hangar.
- True on the PC.

## Checks

`packages/renderer/test/doors.test.ts` (straight lines through every door on six hulls, open and shut, built and by state),
`crates/sse-kernel/src/mount_tests.rs`, `ship_sums_tests.rs`, `tests/ui/doors.e2e.mjs`. Pictures: project files `sse4/handover-screens/DK1-screens/`.
