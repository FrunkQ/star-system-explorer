# GZM1: galaxies named, the Grand Zoom's destination marked, straight or cinematic (23 Dec 2026)

Thread "Mark the Grand Zoom destination" (Opus). Alex 23 Dec 2026 19:54 UTC: "Allow the players to name galaxies like
stars and planets. Would be good on a grand soon to have a fixed circle and label (hud option) pointing at the
destination until it outsizes the small circle. Have an option for a straight zoom (circle will stay in the centre) and
cinematic where is is a more interesting approach". "Grand soon" read as Grand Zoom. Off main c3f3cad. No golden moved.

## Galaxies named
- A galaxy is named as a world is: a typed common name (`rename`) on its own address, a catalogued halo or a satellite.
  The kernel already took one; nothing asked. New: `read_names` takes `kinds` and answers `typed`, every given name on
  things of those kinds at or beneath an address (one ask for all galaxies; the game master's only). Without `kinds` the
  answer is byte for byte what it was.
- One place says what a galaxy is called: `ui-contract/galaxy-names.ts` (`galaxyLabel`, `nameGalaxy`). Four private
  `nameOf`s are gone.
- The Name field (the card's own `CardField`) is on the galaxy's card in Galaxies nearby, Halo cells and the galaxy
  chart, where a change is the campaign's (the Edit desk, no what-if open). Emptied, the catalogue name comes back. It is
  on the undo list. A cell takes the given name of the galaxy it is named after.
- Naming changes no sky, but Galaxies nearby is filed by the whole state's hash, so a name would have cost its 8 to 22 s
  again: the session carries the filed sky over a galaxy's name (`#sky` in session.ts).
- Players: their own screens have no galaxy map yet, so there is nowhere for a player to press. A player's `rename`
  already goes to the GM to approve; it will work here the day a players' galaxy screen exists.

## The mark
`JourneyMark.svelte`: a circle 44 px across with a line to the destination's name and what it lies in. It fades between
0.7 and 1 of the circle's size and is gone once the destination is bigger (`markShows`). Size: a world's diameter, a
system's outermost orbit across, our galaxy about 30 kpc. Over the square levels it is placed from the square's middle,
over the chart room's screens from the biggest picture in front (`JourneyRoom.box`), at the point its camera looks at,
which a view moves off the middle to clear the side card (new `ViewPort.centre`), blended across the seam. HUD switch
"Mark destination" on the journey's line; "Destination" dial on a postcard; `mark=0/1` in a link. On unless the way in
says HUD never. A players' screen names it by the send's own title and never by anything the table was not sent.

## Straight or cinematic
- `path` on the way in (`sse.approach/1`), a "Path" dial on a postcard, `path=cinematic` in a link, and a switch on the
  journey's line that eases over 1.2 s at any moment. The viewer's own next Grand Zoom starts as they left the last.
- Straight is the camera as it was. Cinematic keeps its widths, times and end exactly and swings the line of sight round
  the frame's pole (about 109 degrees, unwinding), lifts then lowers it, and lets the destination drift up to about a
  fifth of the picture off its middle (`journey.ts` `swingAt`). All by factors of ten gone, so it rests at stops. The
  drift ends before the world's level (its globe is always in the middle) and the swing before the ground.
- Reduced motion never swings, and the switch is not shown.
- The numbers (`SWING_*`) are an artist's choice, first pass, for Alex's eye.

A link's own way in was dropped by the player apart from where it starts; its stops, pace, path and mark now count.

The year clock ledger (TP1) went down: `edit.ts` says when an edit takes hold in one place (`editedAt`), 10 uses to 2.

## Checks
Looked at in the cloud (screens in project files `sse4/handover-screens/GZM1-screens/`): the web to the galaxy, cinematic
at 1280 and straight at 390 wide; the system to Earth; a galaxy named on Halo cells and on its chart.
`journey-path.test.ts`, `galaxy-names.test.ts`, kernel `names_tests` (galaxies), `galaxy-names.e2e.mjs` (CI, ui more
group 1), `travelogue.e2e.mjs` (the mark and the switch from the system to Earth).
On the PC only: the whole zoom from the web in True (`journey.e2e.mjs`), not yet run there with this change.

## Fixed on the way
CI's walk (phone, "change a world") counted three presses. On the Edit desk a world's card read who knows it only once
the desk had turned, so the "Known to" eyes came up to 0.4 s after the fields and pushed each one down 35 px under the
hand; a press in that moment was cancelled and made again. An older fault. `BodyCard.svelte` now reads it with the card on
every desk (shown where it was before), so eyes and fields arrive together.
