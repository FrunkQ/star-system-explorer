# AT1: attach and detach ships on screen

Thread "Attach and detach ships on screen", 27 Dec 2026. Built on PR 1386 (UR8). CM1 and CM2 had capture and release in the kernel; no
screen had them, a held craft was not drawn in space, and a released one started at its carrier's middle.

Alex, 27 Dec: "if not a capability we add at some point - we can attach ships and unattach"; the show-off film's last ship is "the ship
undocking from teh metamorphosis before doing the glowing jungle planetfall".

## Built

- **Two facts** (`crates/sse-trigger/src/stand.rs`). `mount.berth`, on a held craft: its middle from its carrier's middle, which way its nose
  and starboard point, and the way it leaves, all in the carrier's frame. `construct.heading`, on a free one: which way it points, held to its
  orbit, the star or the sky. None means it hangs as its shape settles, as before.
- **Release** (`flights::on_release`): it starts from its berth, moving as that place moves while the carrier goes round, pushed the way its
  port faces. It keeps the way it was turned. With no berth the old rule stands (fudge row "Release push direction from the place").
- **`ships_at`** gives `held`, `heading`, and `near` for a held craft with the world its carrier circles.
- **The berth is measured from the builds** (`packages/renderer/src/berth.ts`): doors first (any part whose look is `port`), then nose, stern,
  top, underside and sides. The two doors are put face to face, noses the same way, and the held one is brought in until the doors meet or
  the hulls would touch. `placeCompound` lays ships side by side along one axis, for the plans, and cannot turn one to a door that faces any
  way, so this stands beside it and does not replace it.
- **Drawing** (`space-stand.ts`, `space-built.ts` `drawnShares`): a held craft goes with its carrier, spinning ones too. Craft whose balls meet
  are drawn at one share of their distance; before, each was drawn at its own, and two together cut through each other.
- **The card** (`AttachRow.svelte`): Points, Attach to, At its, By this one's, Attach, Detach. Explore only says; Edit and Play write.
- **Blip-A has no running lights** (Alex: "no running lights on Blip-A - Rocky was blind"): `unlit` on a built part, so the docked pair keeps
  the Hail Mary's.

- **"Make this now" takes the very second looked at** (`makeNowAt` in ui-contract `clock.ts`). It was handed over in years, which at these ages
  are a few seconds out, so a ship let go on the Play desk went on reading "Attached to" until the clock moved (found by the show-off film).

## Checks

`stand_tests.rs`, `stand.rs`, four cases at the end of the `compound` contract area, `berth.test.ts`, `attach-ships.e2e.mjs` (its True part
is on the PC's list). Golden: `areas/compound.jsonl` gains four lines; no other line moved.

## Not done, and known

- The carrier does not recoil, and the middle of a build stands for its centre of mass. Piece 2 (AT2) brings the masses in.
- A berth is measured once. If either craft changes state while joined and its middle moves, the picture moves by as much.
- One craft's shadow falls on the other only where it is inside the ball its own shadow picture covers.
- A held craft's push is the settings' own; the card has no field for it.
- AT2: the let-out line between two craft, a shared spin about the real centre of mass, line tension, and parting while turning.
