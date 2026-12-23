# UF4: the Ground level in the one frame (21 Dec 2026, thread "Move the Ground level into one frame")

Design: one render engine design 14.5 (the ground into the frame), 17 (the frame), 18.9 and 18.10 (three styles; 3D folds into Chart), 19.3 (the HUD's Ground column), 21.2 (Depths), 21.5 (Outside, Hull, Depth) and 21.6 (the Aids). Status row: `handover/status/one-frame.md`.

## The picture and the card

- `surface` (Land, the Ground level's way of looking) says `frame: true`. The GM's screen fills the frame's picture: the world's map while choosing a site (as large as the picture allows beside the card, twice as wide as high), the arriving map, the flown descent and the ground; on a world with no ground, the way down into its air (`GoDown`), left of the rail.
- The site's card is the info panel (`InfoPanel`, kind Landing site, Landing or On the ground): the landmarks, the site's verdict and dangers, the lander, the hour and Land; once down, the verdict stays, with the hour (Dawn, Midday, Dusk, Night and the local-hours slider, moved off the walk pad) and how the ground is drawn (`data-ground-note`).
- The ground is drawn only beside the card, not under it (the stage's right edge is the card's room): fewer pixels than the old page's ground, which kept `surface-map.e2e`'s True presses inside their waits on CI's software GPU (the first push, drawing under the card too, timed out there).
- On the ground the walk pad sits at the foot of the picture, centred in the room the card leaves; the descent's log sits left of the card; the map on the ground opens in the picture's place beside the card, as the World level's planet map does.
- The frame's words: where to land and the verdict, coming down over a place, flying the descent, or where you stand and how the ground is drawn. "Refining…" while the descent is planned, the ground read, or True's finer ground not yet baked.
- Scale bar: on the map, the equator's length over the map's width (the words say it holds along the equator); on the ground, metres a pixel where the middle of the picture meets the ground, found by stepping out along that ray to the walk's reach (none when the middle is sky, or while flying). Rounded to two figures so a walk does not rewrite the frame every frame.
- Home on the ground faces north and levels the view where you stand.
- Time: the campaign's own clock in human time (`FrameFill.campaignClock`), as at the World level; the hour on the card moves the world's clock as before.
- Depths (21.2, question 26): the view says `FrameFill.depths` when the world's column has no ground, and the level line's last cell reads Depths (`levelLine(..., { depths })`, `DEPTHS_WORD`). It is known once the view there has read the world; elsewhere the cell reads Ground.
- On a phone the card follows the picture in the page and ends clear of the frame's scale bar, which sits at the page's foot, so Land is never under it (`phone-edit.e2e`).
- A player's screen (the landing run-through) keeps its own page: same markup, not framed, until the players' frame (UF5).

## Styles and HUD

- Chart is laid in space (`chartTurns`): the Style chip is Chart, True, Wireframe; a choice kept as 3D is Chart. On the ground Chart is still the shaded diagram with contour lines; the contour map proper is UR7's.
- The one HUD list gains 21.5's Outside, Hull, Depth and 21.6's four Aids (Range markers, Colour card, Light meter, Listen; off until ticked) at the World and Ground levels.
- Ground draws one by one, the same tick over every style: Names (landmarks near enough, range and bearing), Grid and scale rings (compass and heading, range from the site, distance to the horizon), Landing (the descent's clock, height, speed and log, the touchdown's verdict; Skip stays), Outside (the air's pressure and the ground's temperature, the sea's waves and tide), Depth (height above the site, a cave's depth; in the Depths, `GoDown`'s pressure and height from the one bar level). Every other element says where it is or what it waits for (`hudWhy`): your places on the map on the ground, craft with UR8, Hull with a followed craft from the flight door's dive course, the Aids with FH10 to FH12, Listen with the audioscope. The World level's new elements say where they are read.
- Outside has no verdict yet ("safe to go outside, in a suit, or not survivable"): nothing in the kernel reckons it, and a verdict from thresholds typed here would be a fudge. It wants a physics block (with its fudge-register row) before it is drawn.

## Tests

- `packages/ui-contract/test/hud.test.ts`: the Ground column with 21.5 and 21.6, the five drawn, a reason for every other (never the generic one), the Aids off until ticked, three styles and a kept 3D read as Chart, each tick off in every style. Seen red with `hudDraws` emptied and with the 3D entry put back. The World column test now lists the new elements.
- `packages/ui-contract/test/levels.test.ts`: Depths on the last cell when the view says so, Ground otherwise.
- `tests/ui/surface.e2e.mjs`: the card in the info panel, the words, a kilometre scale bar and the map over 700 px on the choosing map; on the ground the note in the card and the words; three styles in the Style chip; HUD Names and lines over True draws scale, depth and outside, and unticking Outside takes it away and leaves the rest. Its style presses go through the frame's Style chip (closed by the chip again: Escape on the page also lets the world go).
- `tests/ui/run-through.e2e.mjs` presses True in the Style chip's tray (keeping the owner's 60 s wait on each press) and the hours on the card; `tests/ui/surface-map.e2e.mjs` presses True through `view`.
- Passing locally (Chromium, software GPU): surface, aurora, landing-table, run-through, phone-edit, walk, walks, place, players, party, render, compare, hold-grounds, globe, shell. `surface-map` too, once the ground is no longer drawn under the card.
- `docs/view-controls.md` regenerated.

Left: the contour map and the landing marks on the globe (UR6, UR7); the Outside verdict (a physics block); Hull (a followed craft and the dive's course); the Aids drawn (FH10 to FH12); the Depths' own sounding in the three styles (V5); the players' page (UF5).

## After merge: main's software-GPU job (22 Dec 2026)

- Red on main after this PR: aurora:93 and run-through:192, then surface-map:100 in ui more. All three were the known across-tracks row "True's first frame holds the page on a software GPU". Nothing in the frame made frames slower: on matched local builds the picture size, the frame's words, the chips, the rail, the scale bar, filters and quality placement all made no difference.
- What UF4 changed: the Style chip's tray sets `data-look` before the freeze, so the freeze fell on each test's next 30 s press. And aurora presses a fraction of the map, and the framed map has no offset, so it now lands at 63.86 N 10.10 E (was 63.64 N 10.32 E), by a lava-tube cave. The cave's solids are built again with each ground rebuild, which roughly doubles the hold there.
- Answered by taking True out of the cloud (START-HERE, "The PC GPU check"). Taking shader links and cave building off the page's thread is still owed (across-tracks row).
