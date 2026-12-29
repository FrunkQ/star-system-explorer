# P3D1: players see ships live in their own 3D view

Thread "Show ships in players' 3D view", 27 Dec 2026. Built on PR 1403 (TV12). Alex, 27 Dec: "100% the players need 'em. How do they not - is
it just the same code surely".

## Built

- **One picture for both** (`packages/views/system-chart/src/SystemPicture.svelte`): everything the 3D and True picture is fed from, moved out
  of `SystemChart.svelte` in one commit that only moves lines. The chart mounts it; so does a player's screen (`PlayerSystem3D.svelte`).
- **What a player's screen has to draw from** (`packages/shell/src/players/seat-system.svelte.ts`): the system from its own audience's scene
  (`ui-contract/player-system.ts`), every world and ship where its own kernel says, on the campaign's date. The GM's machine sends one small
  fact, `TableClock` (the date and how fast it runs), with the state it sends already. `OrbitsFeed` is App's own, taken out to be shared.
- **A ship is told as each audience knows it** (kernel `flights.rs` `Told`): a known ship at a station they have not been shown is a ship on that
  orbit; at a world they have not been shown, one in orbit of the nearest thing they do know. No name, count, note or refusal says otherwise.
  `orbits_at` takes an `audience` and leaves out, unsaid, every body whose distance they do not have. A player's session always asks as itself.
- **Faces**: a world is drawn in full only when its audience has been given everything its face shows (`openFaces`); any other stays plain.
- **Told at `scanned`** in the stock data views, or a ship could only be a mark: a craft's design and state (Kestrel, Traveller) and a world's
  size (Kestrel; Traveller tells it already).
- "Go beside" on a player's screen for a chosen ship near a world. A device on its lightest settings keeps the plain 3D with ships as marks.

## Found on the way, and mended

- **Flights were dated from the Big Bang on every player's machine.** A player's screen replays the GM's change inside `replay`, and the flight
  door (`present.ts` `flightIntentOut`) did not look inside it, so a ship under way was drawn as one long arrived. The state hash did not
  notice: it does not cover a flight's dates.
- A secret dock filed under a known world (`.../body:earth/ship:1`, as the screens file them) was taken for the world itself and named.
- **A burning engine stayed dark on a player's screen** when the table had not been told the star's size: how bright a drive looks is set against
  the star's own light, which came out as none. The star's light is then taken as the Sun's, and the frame's words say so.

## Any drawn ship, flown from the screen

What the players were given to see could not be started at the table. Mended, joining what was there:

- **The app's own designs.** The kernel knew a campaign's designs and its packs', not the built-in parts pack's, so a Kittiwake had no figures and no
  "Make this the party's ship", silently. `designs` now has `base-parts` as its floor in `pack-contents.json`, like the parts themselves, and
  "Built to" lists them (`shipDesignsHere`).
- **The press is on the ship's card** on the map as well as in Ships and stations (which only shows with a game pack): `PartyButton.svelte`, with what the
  ship flies as read one way (`party-nav.ts`).
- **A ship taken up keeps its flight.** It was put back at the world it was made at, whatever its log said. `flight-kept.ts` asks `flight_now` where it is
  and reads its flight's legs back from its log.
- **The line at the foot.** The time tools can need a second line (True's Colours); the row was a fixed 96 px, so they covered "Send this view". It grows.
- **The flight computer's line** called a carrier by its address. It now says the drawn ship's own words. It is the game master's alone: a player's
  screen follows no ship and never asks for `flight_figures`.
- **Engines glowed bigger on a player's screen.** The finish's own glare is off while the star draws its glow; a player's screen reads no star
  picture, so theirs came on. Beside a craft it now stays off for both.
- **Earth has no bright edge on a player's screen until they know its air** (`facesOpen`): the plain world says nothing of what is kept back. Meant.
- **The look at another state** (`StateRow.svelte`) was dropped whenever the same facts were read afresh, not only when the craft changed state.
- **`scripts/build-shell.sh`** did not rebuild the kernel for a changed `.json` that is compiled into it (`pack-contents.json`).

## Joined with main after 1397 (28 Dec)

- A held ship's berth, doors, line and turn (`held.*`, `heading.turn`) are left out with the rest when a player is not shown its carrier, and a
  known carrier says nothing of a hidden ship turning with it (`two_on_a_line_are_told_only_to_those_who_know_both`).
- The face of a look ahead's date and the infrared colours, new in `SystemChart.svelte` on main, are in `SystemPicture.svelte` now, by `reads(address)`.

Joined again after 1400 (voyages) and 1409 (a world's air at once): the flight dates fix is main's now, and the quick air is read in
`SystemPicture.svelte`. `traveller-codes.json` moved in one line again: the Traveller pack changed on both sides, so its hash is a new one.
A steady burn is now written in the log as `two_burns`, which `flight-kept.ts` reads back as the torch it was planned as; and a ship taken up on its
way also says what each leg leaves in its tanks, from its record (the fuel itself was always the kernel's). `flight.e2e` took a ship up again and
expected it at Earth: it is now still on the flight it left its drift on, and is skipped to its arrival.

## The joined pull request (28 Dec): surface blocks, Starship to Mars, default landers, ship faces, then this
- Ships with faces wear them on players' screens too: how a craft feels is worked out in `SystemPicture.svelte` from the ship as that seat was
  told of it.
- **A player's screen read its whole system again at every message from the game master**, each step of a walk included, and set them in a queue:
  their ground answered to a change after 14 to 20 s, and after 55 to 65 s once each reading also fetched ships, orbits and faces
  (`landing-table.e2e` found it). Now one reading runs at a time, and only when an event, the place, the data view or a boxed place has changed
  (`readScene` in `Players.svelte`): 3 s. Seen in headless Chromium, True off.

## Joined with the joined run, PR 1427 (28 Dec)
- `keep_back` came back with it from 1408 and is gone again: `Told` is the one rule.
- **A ship broken up (DS1) named a secret world to players told of the break.** It was put back to the second it broke after the
  audience's words were chosen, so it carried the log's own. It is now put back first and told like any other craft; one that was
  down to dock later no longer answers as docked. Test `a_ship_broken_up_at_a_secret_world_is_told_by_what_is_known_round_it`.
- `SystemPicture.svelte` takes OB2's early clouds, ground ahead of the camera and the star's `light_left`, so players' screens have them too.
  Pieces of a broken ship go to players' 3D view by the same drawing code; not yet looked at in True.
- **What an audience knows is read as of now** (`shown_to`), whatever date is looked at, as a player's own scene and their groundworks are.
  Before, `ships_at` and `orbits_at` read it at that date: a ship revealed today was missing from a look back, and one taken back today was still
  in it. Test `a_look_back_is_told_by_what_is_known_today`. What happened (docked, broken up) is still read at the date.

## Joined with "placed things start as the game master's own secret" (PR 1408, 28 Dec)

- `Told` is the one rule for what a player hears of a ship; their `keep_back`, which held the gap until now, is gone and its test passes.
- A hidden ship made the party's becomes "heard of" from its own card too (`PartyButton.svelte`, moved from `Constructs.svelte`).

## Checks

`ships_told_tests.rs` (two roles, a secret station, a secret world, orbits, a craft's look); `ui-contract/test/players-ships.test.ts` (a GM and
two players on kernels of their own: orbit, dock, let go, hide); `flight-kept.test.ts` (waiting, flying, at a stop, home, broken off; the app's own ship summed); `player-system.test.ts`; `players-ships.e2e.mjs` in the browser (a desk and a phone:
docked at a secret ship, then that ship revealed), its True part on the PC's list (beside the docked pair; the engines lit, laid beside the GM's own
screen; the docking, the letting go and the flight are all started from the app's own buttons). `tests/golden/contract.jsonl` did not move; `traveller-codes.json` moved in one line, the
Traveller pack's own hash, as its data views say more now (0.1.1).

## Not done, and known

- **Next: sealed seats.** They have no kernel, so they keep the plain picture. They are the seats where secrets matter most: the GM's machine
  would have to send each what it may draw.
- Ordinary player screens replay the campaign's record, so what is hidden there is hidden, not secret (as before). Nothing drawn or asked for
  reads past the audience.
- Only the table as a whole can be shown or not shown a ship from the screens today: the Known to list has no row for a role made on the
  Switchboard, and the role's Discoveries list worlds of the opening system only. The kernel answers each role; the tests set it there.
- A thing's address counts what was put at a world before it (`ship:2`). It is in a player's data, not on the screen.
- Tracks and planned courses are not given to players.
- `view-controls.e2e` stays red at its galaxy part, as on main; its system part passes.
- Small worlds of a belt are drawn on the GM's screen only.
- A ship carried by a craft that is itself on a course has no `near`, so it is not drawn beside anything (as on the GM's screen).

- **The Physics screen on a phone.** The base light blocks brought longer names into the flow editor's picker, which is
  as wide as its longest name, and the page went 4 to 11 px sideways (`shell.e2e`, red on CI at d7a2ea98d). On a phone
  the picker now takes only the room left on its line, whatever the names.
- **Main joined again, 28 Dec (1430, 1431).** The Moon and Mercury heights (L7d, L7e) met the surface blocks in
  `atlas.rs` and `landforms.rs`: `fills_at` and `finest_within` now use `sse_core::sphere`, whose angle is the same sum,
  so main's own helpers (`to_dir`, `dot`) and one plumbing mark go. No golden moved.

## The button waited for quiet (29 Dec 2026)

"Make this the party's ship" came only when two reads had both finished with nothing changing meanwhile: how the ship flies (about 0.2 s) and where its log has it (0.5 to 3 s on a busy machine). The card reads its craft afresh up to four times in a second after a change, and each time threw both reads away. On the slower online machines the button sometimes took over 15 s and `players-ships` failed (PRs 1435 and 1440, at the same line). Now the button is there as soon as how it flies is known and stays through later reads; a press before the log's read is in asks for itself. That was half of it: online the press itself then waited over 15 s, its two small asks at the back of the ordinary queue behind the refreshes a change of state had just set off, each needing a turn of a page busy drawing. The press now asks `urgently`, and a read ahead that has been overtaken is not asked for. With the page slowed 8 and 16 times: 6 to 11 s from press to answer before, 0.2 to 1.2 s after. Any press that must ask the kernel should go through `session.urgently`.
