# Placed things start as the game master's own secret

From the test of SSE4 as GM and player, 27 Dec 2026: a wreck the GM had just hidden was on the players' list in the
first minute. Alex chose, on a card the same day, "Only I know, until I reveal it", which reverses question 6 of the
secrets design (section 9). `PLACED_IS_KNOWN` in `ui-contract/src/by-hand.ts` is the one place to turn it back.

## How a thing starts hidden

- `create`, `make_thing` and `adopt_dressing` take `known`: `"gm_only"`, or the address of another thing. It is written
  in the thing's own first event, so no player's screen is sent it even for a moment. Left out, all is as before:
  generated worlds and stars are untouched.
- `"gm_only"` writes `observe.view.players`: what every audience of players sees until told more, seats added later
  included. An address writes `observe.with`: as known as that thing until it has a grant of its own. A place goes with
  the construct it was made for, and the rest of a base with its first piece, so one press shows or hides them all.
- Order at each level: the audience's own grant, a tag grant, the players' start, then the thing it goes with, else its
  parent. "This and what is in it" reaches things that carry a start of their own.
- What splits off a thing with a standing of its own goes with it (`observe.with`), so a piece of a hidden wreck is hidden.
- Making a hidden ship the party's ship lets the table hear of it; its details stay the GM's to tell.

## What reaches a player

- `share.svelte.ts` checks every send for each role before it leaves (`ui-contract/src/players-see.ts` `forAudience`):
  selection, world, camera, landing and what stands round it. What the role does not know is left out; a place that is
  itself a secret shows a blank screen. While the kernel is being asked, a screen keeps what it had.
- A landing at a hidden thing went out under its name ("Mars, landing at Sallow Wreck"). The site and the title now go by
  latitude and longitude for a role that has not been shown it.
- `ships_at` for players no longer names a hidden carrier or place a known ship is at. A data view chosen by a screen
  no longer lifts a GM-only thing.
- A note, link, light or holding told to players is held back, or drops the name, where it is about a thing they have not
  been shown (`kept_from`, and a note's `links` in the scene): the item's own audience is not a way round the thing's.
- A postcard taken on the ground goes behind a held screen only for a role that knows everything placed on that world.
- An ordinary player's screen still replays the campaign's record ("hidden, not secret", as the design says): its kernel
  tells it nothing, but the name is in the record it holds. Only a sealed seat never receives it.
- Not changed: worlds and systems placed by hand, and links and lights, which already start GM only.

## Ground worked for a hidden thing (second pull request)

- `set_groundwork` takes `made_for`, the address of the thing the ground was worked for. Left out, a work changed keeps
  the one it had; null clears it. Players are never sent it. `putBase` (a mine's pit and tip) and `putConstructs`
  (`works`) set it to the first thing of the set, so the thing is made first and its ground after.
- `groundworks_on` leaves the work out for an audience that has not been shown that thing, and numbers the rest after,
  so a list never has a gap. If the thing is gone from the scene altogether its ground stays back too.
- A player's own kernel lays only the ground that player knows under `plan_descent`, `plan_ascent` and `read_dams`.
  Heights, walking and what stops a walker are drawn from the same sent list, so there is no second copy of the ground.
- A landing's `works` and `dams` are read again for each role as it is sent (`players-see.ts`, `share.svelte.ts`):
  hiding a thing takes its ground back without the Land screen open. A dam passed off as natural now keeps its lake for
  players: they were sent it under an id their list did not have.
- Limit: a role told of a dam the table is not told of sees its wall and no lake (dams go out as the table has them).
- Ground worked by hand with the ground tools (DG1, DG2) says what it is "Made for". Left alone it is taken to be for the
  work it digs into, else for the nearest thing within 200 m that players do not know of, else for nothing (`dugFor`), and
  then players see it. Works made before this name no thing and are told of as before.
- The game master standing in a hollow players are not told of is over it on their screens, never under the ground.
- A landing's mark (LB1) is made for the ship that landed: the party's own, or the craft overhead its design is flown
  for (`whoLanded`; of several alike, one the table does not know). Players have it once they know of her. A stock
  lander, or a design with no ship in the record, leaves a mark for all to see. Whose it was stays in the GM's note.
- A landing sent and then moved on kept the title and place of the first one, so a wreck hidden since was still named.
  `landingMoved` says where it is now, and `siteTells` reads the title and the photograph's words as well.

## Places, and roles in "Known to" (second pull request)

- The stock and Traveller data views now tell players of a place on the ground once they know of it: its name, kind and
  position (`feature.*`, `place.*`, `name.common` are obvious). A place still starts GM only (`PLACED_IS_KNOWN`).
  The Traveller pack's hash in `tests/golden/traveller-codes.json` moves with those three lines (epoch
  `2026-12-28-traveller-pack-tells-of-places`); no code in it does.
- `name.common` is what everyone calls a thing now, so a world the game master renames goes by its new name for players
  too. Before, they kept the old one. `subjectName` reads it first; views leave every name fact out of their lines.
- "Known to" has a row for each role on the Switchboard with an audience of its own. The screens tell the session the
  roles (`Session.setRoles`) and `known_to` takes them as `roles`; nothing about them is written to the record.

## The rest

- The Switchboard says "Sent", and why, when players get little: they do not know what was picked, they know no orbits,
  no world is picked, or the photograph is kept from them.
- Choosing a desk, Escape and the browser's Back put the Switchboard away, to the view it was opened over.
- F on Play hides the frame's foot (words, chips, shutter) and the ground's walk and film bars.
- The landing map marks what is on the world's record with squares, open where players know of nothing there.
- A postcard on the ground is kept by its site; the Land screen keeps no camera.

## Checks

`start_hidden_tests.rs`; `players-see.test.ts`; `by-hand.test.ts`; `tests/ui/placed-secret.test.ts` (a sealed screen's
wire, an ordinary screen's reads); `tests/ui/placed-secret.e2e.mjs` (the GM window's wire, the player's page, and each
fault above).
