# PV1 and PV2: send players the whole view

Design: `handover/design/SSE4-what-players-see-design.md` (accepted by Alex 9 Dec 2026, questions 1 to 4 and 6 to 12;
question 5, the two words, still open, so PV3 waits). Thread "Send players the whole view", 9 Dec 2026.

## PV1: a send is the postcard, and the dial

- **`Shown` is the bookmark's record.** The place variant (`ShownPlace`, `ui-contract/src/seat.ts`) extends `ViewRecord`:
  scope, scale, world, above, site, instrument, date, view (style, lens, HUD), selection and camera all travel. `focus`
  became `selected`; `steer` became `freedom`. `sendOf(record, extra)` copies a record as plain data; the shell's
  `here()` and the Playbook's `showOf` both use it, so a preset sends its bookmark whole. The live date is left out
  (it follows the campaign's now); a bookmark's date travels.
- **The players' page opens the card's instrument.** Each GM screen document declares how it reaches players
  (`players`, below). On the GM's machine the share puts the live part (`Shown.part`) or the instrument's own players'
  screen (`Shown.screen`) on every send at the wire (`withReach`). The players' page puts that part in the box of the
  role's layout that takes what is sent (`sentBox`: a box marked `sent`, else the first filling picture box that holds
  no place of its own), keeping the layout round it (`withSentPart`). Today: Chart (2D gives the players' chart; 3D,
  True and Wireframe give the 3D stage), Atlas, and Globe and Land by their own screens as before.
- **The dial.** `freedom.ts`: Watch, Look, Adjust, Roam; each declared control has a `rung` (look, adjust, roam;
  adjust when unsaid). `Board.freedom` replaced `Board.steer` with the same rule (screen over role over Everyone);
  `freedomOf`, `setFreedom`; driving sets Watch and turning off Watch lets go. The wire carries `freedom` only when it is
  not Adjust. `ScreenRuntime` draws a control only when the layout left it on and its rung is at or under the dial
  (`controlsAt`); a part whose every control is above the dial is a picture. Rungs given: chart select, card's moon
  link, table's name link and the 3D stage's turn are Look; the table's sort, the Atlas page's presses and a web
  page's Use are Adjust. Nothing is Roam yet (PV3 brings Roam's stepper and folded rail).
- **Switchboard.** A select per Everyone, role heading and screen (`data-freedom`), the stop's words on hover
  (`FREEDOM_GIVES`); Drive and Let go show at Watch. Players' page at Watch: inert, "Watch: the game master has this
  screen", no Ask.
- "Send this view" now also shows when the instrument or view style in front differs from what was sent.

## PV2: every screen can be sent now

- **Declarations.** Every `*.gm.json` has `players`: `{seat: "live", part | by_style | screen}`, `{seat: "still"}` or
  `{seat: "gm", why, instead}` (`players-reach.ts`, checked by `checkScreen`). 4 live, 19 still, 11 GM tools.
  `tests/ui/players-reach.test.ts` and `tests/ui/players-reach-ledger.json`: every GM screen declares, live ones name a
  part or screen that exists, and the still and GM counts go down, never up (rewrite with `WRITE_LEDGER=1`).
- **Photographs.** `shell/src/run/photograph.ts`: the stage's chart area is copied with its styles written in (a fixed
  list of about 90 properties, not all several hundred: copying all was slow), canvases turned to pictures inside the
  frame they were drawn, drawn through an SVG into a JPEG at most 1600 px. Taken when "Send this view" is pressed on a
  still instrument while on air, and when the GM leaves a still instrument while on air (`$effect.pre`, before the next
  screen draws), so the Switchboard's Send can take it. Kept for that view only (place, instrument, scale, selection,
  style). Capped at 1.5 MB as text (`PHOTO_MOST_CHARS`).
- **Knowledge never travels.** A photograph carries the audience it was seen as (the GM's See as; the game master's
  own lens is "gm"). `photoFor` at the wire takes it off for any role that sees as another audience and says so
  (`photo_withheld`); a Full control role takes any. A seat now carries its own `shown` whenever it differs from the
  table's, so a role never reads the table's photograph by falling back to it.
- **Players' side.** `sse.view.still` (player-stack) draws the photograph in the sent box: "Sky from here: a still, as
  sent at 13:17". A withheld photograph, or a still sent before any photograph, draws the nearest live part at its
  scale (globe for a world, chart above) with a line saying so.
- **Live card.** The Switchboard's Live card says how the view goes (`reachWords`): live, as a photograph taken at a
  time and seen as whom, not yet photographed, or a GM tool with why.

## Checks

- `ui-contract/test/board.test.ts` (dial, driving, photographs by audience), `ui-contract/test/players-reach.test.ts`
  (record, wire, sent box, dial, declarations), `tests/ui/players-reach.test.ts` (ledger), `part-controls.test.ts`.
  Run against the code with the fix removed and seen red: the photograph test with `photoFor` taken out of
  `boardWire`; the ledger with a GM tool turned into a still.
- `tests/ui/steer.e2e.mjs` rewritten for the dial, plus PV1 (chart sent in 3D arrives as the 3D stage) and PV2 (Sky
  from here seen as the game master goes to no player and says so; seen as the table it still goes to no player and
  the Switchboard warns; ticked, it arrives captioned as the GM's own view with a real picture in it). PV2a seen red:
  with the photograph labelled by See as again, the e2e fails "the GM's own view does not reach a player by default";
  with `gm_view` not honoured by `photoFor`, the board test fails. Screenshots: project files `sse4/handover-screens/PV-screens/`.

## Honest limits

- A photograph is the instrument as the GM's screen draws it, and no still view yet draws only what a seen-as role
  knows (Sky from here shows its GM-only note; the chart at See as fades unknown worlds but still names them). So
  (PV2a, the coordinator's ruling: a leak, not a limit) every still's photograph is labelled the GM's own view whatever
  See as says (`audience: "gm"` unless the screen says `players.sees_as`), and goes to no player. The Live card says
  so and warns; ticking "Let players see my own view" marks it `gm_view` and every screen takes it, captioned "the game
  master's own view". The 19 views are listed in `handover/status/run-desk.md` (PV2a) and counted in the ledger
  (`own_view`, down never up); each leaves by drawing nothing its role does not know and saying `sees_as: true`.
- Photographs use the browser's fallback fonts where the page's own fonts are not written in.
- Players' parts do not yet frame the sent camera or draw the sent lens; the record carries both for when they do.
- While driving, the camera is left off each follow (every turn would be a message to every screen); sends carry it.
- Not done here (PV4): arrive by zoom, the GM's hand on a selected screen, Identify, typed display names.
