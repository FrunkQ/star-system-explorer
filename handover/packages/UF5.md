# UF5: the players' page and the phone in the one frame (22 Dec 2026, thread "Move players' page and phone into one frame")

Design: one render engine design 14.3 (the players' frame), 17.5 (planning on Play), 17.9 and 17.10 (sheets on a phone, the rail). Status row: `handover/status/one-frame.md`.

## A player's screen

- `Players.svelte` puts what it draws in `players/SeatFrame.svelte`: the level line, the picture, the words and chips, the time line. The sums are `ui-contract/src/seat-frame.ts` (which part is the picture, which level a send is at, what the line may name, what each dial stop fills).
- The level line is read, not pressed: eight levels, the level in view marked, and a name only where the seat's own scene or the send carries it.
- `pictureOf`: a grid or stack with exactly one part that fills a box is a picture; its other parts are the info panel's sections, in area order. A page, tiles that wrap, cards only or several pictures are arrangements the GM made on purpose, and keep their layout inside the frame, scrolling there. A box that holds another place is never the picture, because the level line would name the wrong place.
- A picture hands the frame a `SeatFill` (`PlayerContext.frame`): its words, metres a pixel, Home, and the view controls it can honour. The chart gives words; the 3D system gives chips (the player's own view over the one sent, until the GM sends again) and Home; the globe in orbit gives words and a kilometre scale; Land (the landing run-through) is framed as the GM's is.
- The dial: Watch shows no rail and no chips, Look the rail, Adjust the chips too (`seatPlaces`). Measure and Postcards are drawn quiet and say what they wait for, so the rail is the same familiar one.
- Theme, symbols, screen effects and the performance readout moved into More.
- The date: the GM's machine words it in the campaign's calendar and sends it with the clock (`clock_words` on the manifest and the state message). A sealed seat is not told the time between scenes today, so its screen shows no date rather than an old one.
- A stream's clean output, an embed and the tabletop are drawn as they were, with no frame.

## A phone

- One width decides it everywhere: `chart-grammar/src/phone.svelte.ts` (760 px).
- A framed level is the screen: the bar, the level line, the picture, one line of words with View and the camera, the time. Nothing is below the fold.
- The tools are a tab that opens as a sheet; so is the card (`InfoPanel` now places itself, so five views lost their own copies of that CSS). The card waits for a press: a press on a thing in the picture opens its card.
- The chips fold into one View button. Its sheet shows every chip's options at once, so a choice is two presses, as on a desk; `walk.e2e`'s press budgets are unchanged.
- Escape puts a sheet or a chip's tray away and no more. It used to be read by the page as well, as a step up a level.

## Planning ahead on Play

- The Play desk's clock has a sprung shuttle: held to the right it looks ahead at about a day, a month or a year a second, forward only, and stops where it is let go; "Looking at (date)" and Back to now stand beside it. The campaign's now, the save and the players' screens do not move. It goes through the door (`plan_ahead`, whole seconds past now) and stops at the end of the star's life.
- It is offered where the clock runs in human time today: System, World and Ground. The design also names Local stars; nothing there moves in human time until UR5 brings the stars' own motion, so it is not offered there yet.

## Tests

- `ui-contract/test/seat-frame.test.ts`, `clock.test.ts` (planning), `p2p.test.ts` (the date's words), `screen-commands.test.ts` (`plan_ahead`).
- `players.e2e` (the frame at a desk and on a phone), `galaxy.e2e` (a framed level on a phone: no page, sheets), `time.e2e` (planning ahead leaves the campaign and its state hash alone).
- `nav.mjs` gained `openCard` and `seatMore`, and `view` opens the phone's View sheet. The tests that press a theme, symbols or a card on a phone go through them.
- The guided walks "Take a postcard" and "Land on a world" gain a phone step that opens the card, and `walks.e2e` walks them.
- `shell.e2e`'s watch on the card's fields read a pixel of rounding as a move when the card finished opening (two rounded offsets subtracted); it now measures the distance and rounds once. A real move is still caught.

Left: a player's screen cannot look ahead, because no orbital phases are sent to it; Measure, Postcards and an album for players; one press that tucks the rail and the card away together (17.9) at a desk; Local stars and System on a phone are the old page until UR5 and UR6 frame them.
