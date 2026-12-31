# GV6: a drop ship brings a vehicle down and leaves it there

Thread "Model Mars rovers and future vehicles", 31 Dec 2026. Alex: "have a dropship drop one". Read as: she lands, sets it down so that it can
be driven off, and leaves without it. Not let go from a hover; Alex was told, and may still ask for that.

## Done

- **The Fulmar vehicle lifter** (`lifter-frame`, `lifter-leg`, design `fulmar` in base parts, so in every campaign): an open frame on tall legs,
  eight engines, a two-seat cabin, room underneath for one vehicle. For worlds with little or no air: its heat limit is 1 W/cm².
- **Under her** in the landing panel: every vehicle the campaign's packs have, and why the ones that do not fit do not (too tall, too wide, too heavy).
  The room is read from her drawn shape. A lander says it carries by `carries_kg`; none of the others does, so nothing changes for them.
- **On the way down** it hangs under her, on the players' screens too (`LandingShow.cargo`).
- **Let the … go**: let down over five seconds, then it is a construct of the campaign's own, known to everyone who watched. One Undo takes it back.
  It drives out between her legs: under her only her feet are in the way.
- **Send her up**: she flies off and the party stays (`LandingShow.left`). Offered once she has nothing under her and enough propellant.

## Where

- `packages/renderer/src/lander-cargo.ts` (pure: room, fit, where it hangs, times), `packages/views/surface/src/drop-cargo.svelte.ts` (what is aboard
  and what became of it), small hooks in `Surface.svelte`.
- Tests: `packages/renderer/test/lander-cargo.test.ts`, `tests/ui/drop-ship.e2e.mjs`.
- Fudges: GV6-fulmar, GV6-leaving.

## Owed

- A set-down on worlds with thick air: a small buggy down a ramp from the Kittiwake's hold would do it.
- Letting go from a hover, if Alex asks.
- True on a real graphics card.
