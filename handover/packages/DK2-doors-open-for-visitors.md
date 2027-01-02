# DK2: doors open for visitors

Thread "Add doors craft can dock inside", 1 Jan 2027. Alex, on a card: "Build it, doors open for visitors" (doors open by themselves for
arriving ships; the GM can untick any door to keep it shut). Asked for by the thread "Show where resources and fuel are", whose trips use it.

## Built

- **Sizes kept with a design** (`sizes` on `sse.design/1`, and beside `build` on a thing that has its own): `across_m`, the craft's box in
  each of its states, and `doors`, each door's opening and room as planes in the door's own directions. Written by `withSizes`
  (`packages/renderer/src/door-sizes.ts`) wherever a design or a base is kept, from the same lines `insideOf` measures a berth by. The
  base parts pack carries them for its ready designs: `scripts/door-sizes.mjs`, checked by `scripts/check.sh`.
- **The kernel's fit** (`crates/sse-nav/src/doors.rs`) tries the craft's box against those planes: in, part, no. A box is never smaller
  than the craft, so it can call a tight fit too big, and never the other way. `door-fits.json` holds the picture's answers for 1,620
  cases, and both sides are tested against it. No sizes means not known yet, never no.
- **A door that opens by itself**: `visitors: false` on a part keeps it shut; missing is yes. The tick is in the Shipyard under the door,
  and in the floor plan beside the gate's button.
- **One door asked to move**: `ask_door` writes the fact `construct.doors`, which wins over the craft's state for that door alone, until
  the craft is put in another state. It takes the time the craft's own states give that door, or 60 s. `doors_of` says how each door
  stands, how long it takes, whether it opens for visitors, and what of a given craft goes in.
- **What opened by itself shuts by itself** (rule agreed 2 Jan with the coordinator and the fuel trips thread): after the last visitor is
  through. What somebody opened or shut by hand, or by the craft's state, stays as they left it. The fact keeps both apart: `hand`, and
  `visits`, one for each craft it opens for, from when until it is through. How the door stands is worked out from those (`doors::stands`,
  `doorStand` on the screens, both held to `door-stands.json`), so nothing has to be written when it shuts.
- **Orders are planned in any order**, so an ask is also written into each later writing of the same craft's doors.
- **A visitor is kept under a code, not its name**: a player who knows a carrier reads its doors, and may not know who calls there.
- **The card**: a shut door that opens for visitors is offered as readily as an open one, and is asked to open as the craft is attached.
  "Open it now" and "Shut it" move that door alone. Let go, a craft inside has the door opened: on Play it waits for it, on Edit it is out
  at once. The door shuts when the craft is clear, by the push it was given; one given no push keeps it open.

## For an order

`doors_of {address, visitor, at_s}` gives each door's `fit` and `takes_s`. `ask_door {address, door, open: true, visitor: "<ship>",
through_s, at_s}` answers `granted`, and `there_s`, when it stands open; a door kept shut answers `granted: false` with `why` in words, and
nothing is written. Attach at `there_s`. The door shuts from `through_s`. Without it the door stays open for that ship, which then asks
again with a `through_s`, or with `open: false`. The same ask again by the same ship takes the place of its own.

## Not done

- An order taken back leaves its ask of the door where it is, unless it says `open: false` for its ship.
- Designs in packs from the store have no sizes until they are kept again, so their fit is not known yet to the kernel.
- While a door asked to move is on its way it is drawn as it was, then as it is.

## Checks

`crates/sse-nav/src/doors_tests.rs`, `crates/sse-kernel/src/doors_tests.rs`, `packages/renderer/test/door-sizes.test.ts`,
`tests/ui/doors.e2e.mjs`. Pictures: project files `sse4/handover-screens/DK2-screens/`.
