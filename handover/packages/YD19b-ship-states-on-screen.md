# YD19b: ship states on screen

The renderer half of YD19 (kernel half: `YD19-ship-states.md`). Design: Shipyard section 21, render engine sections 24.3
and 25, questions 35 to 37 (Alex 20 Dec 2026: "Yes to all"). Asked for by Alex 25 Dec 2026 ("Push on with those in sequence").

## What a person sees

- **Shipyard.** A strip of the design's states sits on the picture. Pressing one plays the change: parts let go drift
  off, halves part on cables, hinged parts fold, and a spinning ship turns at its true rate. The States tab adds, names
  and edits states (what is let go or let out, poses, spin, the times to other states). They are kept with the design.
- **A craft's card** (Ships and stations, the party ship, a body's card): a State row.
  - Explore looks and writes nothing.
  - Edit sets how it stands, now.
  - Play begins a timed change, a dated fact in its log. The picture follows the campaign clock.
  - Players ask the game master for a change to their own ship.
  - A change that lets something go is marked "one way". Nothing is refused.
- **Built to** (Edit, on a craft's card): builds the craft to a kept or pack design. No screen offered this before.

## How it works

- `construct.state` is a new fact, `{state, from?, since_s?, s?}`, with `since_s` in seconds from the universe's present.
- `ship_sums` answers for one `state`, and `ship_of_construct` flies the ship in the state its fact gives from that date.
- `packages/renderer/src/ship-states.ts` poses a build between two states (`shipPose`) and runs the look (`ShipStand`).
  The builder scene moves the drawn parts; it does not rebuild them. A ship standing still draws no frames.
- The turn is about the shared centre of mass the kernel answers, never the renderer's own sum.
- base-parts: solar panels, radiators and legs got hinges with named poses.

## Limits

- A look takes about 4 s in the Shipyard, on Explore and on Edit, whatever the stated time. The blueprint room keeps its
  old size until the look ends, so a ship letting out can pass the edge of the room for those seconds.
- The drawn turn stops at 60 turns a minute. The figure said is the true one.
- Folded panels and radiators still count in full in the sums (YD15).
- The party record's own copy of its ship is not refreshed when the state changes.
- Reduced motion shows the end of the change and no turning.

## Not in this package

Auto states by the flight computer, panels that face the brightest star, radiators edge-on and power from the true
angle (follow with YD15). Ships turning on the system and world stages, and the view from on board, are UR8.

## Tests

`packages/renderer/test/ship-states.test.ts`, `packages/ui-contract/test/ship-states.test.ts`, `ship_sums_tests.rs`, and
`tests/ui/ship-states.e2e.mjs` (its own line in ci.yml) with the Hail Mary. True was not looked at; it waits for Alex's PC.
