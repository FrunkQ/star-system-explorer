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
- Ordinary player screens replayed the campaign's record, so what was hidden there was hidden, not secret. Since SV8
  (`SV8-players-copy.md`) they hold only what their audience has been told.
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

## After the merge: True on the PC (29 Dec)

- On the RTX 4070 (WebGL2), at 7181e8536: `craft-in-orbit`, `engines-burning` and `system3d` pass; engines glow alike for
  the game master and a player; a destroyed ship's fireball, broken hull and debris show on a player's screen.
- `players-ships` stopped in all six runs there, at five different steps, each after a wait of 15 to 20 s soon after the 3D
  view was sent. Cause not yet known. Its console fills with "attempt to use a deleted object".
- **That message has a cause of its own, mended here** (`stage/builds.ts`). On WebGL2 a shader let go while it was still
  being built was deleted at once, and three.js went on asking after it every frame for ever; `Builds.idle` then never
  came, so a still or the shaders prepared ahead could wait for ever. It is now deleted once it is built. Whether this is
  also the pause is for the PC to measure.
- **"Make this the party's ship" came late, or not in time.** `players-ships` stopped once online (PR 1452, 29 Dec) with
  the button not there 15 s after a new state. It waited on where the craft is as well as how it flies, five or more
  asks one after another, and every change of the campaign began the wait again. Measured on the game master's card:
  shown 4 s after the card opened, 9 s with the processor busy. Now it waits only on how the craft flies, and an answer
  counts until a later one is in: 0.3 s and 0.6 s. A press just after a change asks again, so it never takes the old
  state's flying. Those asks go in the urgent lane (found on PR 1440, where the press alone passed 15 s online), and where
  the craft is is read ahead only for the newest change. A failed scene read no longer empties a ship's card.

## The pauses that were left in True (29 Dec)

The PC's runs of the evening passed, but still showed the page's own script holding it: 4.4 to 5.8 s after landing in
`aurora`, up to 2.8 s in `players-ships`. A processor profile of both, taken here:

- **The ground was laid again on every frame until its fine tiles came.** `buildMeshes` compared the tier with that of the
  baked ground, and there is none before its tiles arrive, so the two never agreed: eight layings of about half a second
  each on the way down. It now remembers the tier it was laid for. `data-ground-laid` counts the layings, and
  `hollows.e2e` holds it to six.
- **All the caves within 25 km were shaped, twice.** At the aurora test's site there are 131, the nearest 2.8 km off,
  1.3 million triangles, 3.4 s of a 5.3 s laying here. Only what the baked ground can reach is shaped now (`cavesWithin`;
  9 there on the basic tier), once each, after the ground character is in; a change of tier shapes only those it brings
  within reach. The cuts of caves further off were never seen: the ground opens only where it is baked. Seen from high
  on the way down, a pit more than that far from the site is no longer drawn. `welded` does the same sums with numbers in
  place of text keys, in half the time, to the same bits.
- **Wireframe's lines were found for every mesh, in every look.** They are made when Wireframe first draws them.
- Together: the longest laying here from 5.3 s to 0.8 s, and all of them from about 14 s to under 2 s.
- **`session.stack()` copied every pack at every call**, and about a hundred places ask it, many at each change: 11.8 s of the
  65 s the game master's page was busy in `players-ships`. It is copied once for each stack in force and shared. Nothing
  writes in what it is given: the interface tests and 21 browser tests were run with writing in it forbidden. One screen
  had leaned on the slowness: "Kittiwake added" on Ships and stations was wiped by the list's own read landing after it;
  that read now takes back only its own words.
- **Shaders built twice** (`players-ships`, the game master's page; 104 of 157 programs here). 95 are the same shader in another
  canvas: each 3D view opens a graphics device of its own, and nothing built on one can be used on another. The browser
  keeps the built code for those (that is how True is prepared ahead), so what is left is three.js writing the shader's
  text again. Left as it is: sharing one device between the views is a change to the world stage, for its owner. The other
  9 were in the same canvas, the world's own 53 KB shader among them, thrown away and built again two seconds after each
  opening. `stage/builds.ts` now keeps the last 24 nothing draws with: none is built twice.

**On the PC (30 Dec, RTX 4070, `aurora`, one profiled run each):** the longest pause went from 7.2 s to 1.1 s in WebGL2.
In Chrome's WebGPU it went from 5.7 s to 2.8 s only, four times over: each time the ground was laid again (as its caves
and its character come in) its graphics half was made anew, and three.js wrote all its shaders out again, 1.7 to 2.0 s.
The ground's shaders depend on its size and the device's tier alone, never on what was baked, so `setGround` now keeps
them and hands them the new ground (`place` sends everything again when the ground is another one). Here it is made once
a landing in place of three times. `ground-laid-again.test.ts` holds that nothing of the ground before stays.

**What was still left in Chrome** (the PC again, two runs of each build): 0.8 s in one run and 2.3 s in the other. The
first had stayed on Light, which draws no rocks or plants as shapes. The second went up to Full part way, when the card's
speed was measured again, and all of the new tier's shaders were written in one go; plants were written again at the next
laying too, and once more most likely when the smoothed edges were given up (a change in the number of samples writes
every shader in sight again). Nearly all of that text was the same two shaders over and over: every rock shape had a
material of its own (24), and so had every plant shape (some 30 to 50). Rocks now share three, one for each rock
structure, and all plant shapes one; what differs is in the mesh's own attributes. Counted here at Full at the aurora
test's site: 78 rock and plant shaders written before, 8 after, and the picture is the same. Plant shapes are kept when
the ground is laid again with the same plants. Not to be undone by adding attributes: three.js shares a shader between
instanced meshes only while theirs and the matrices need no more than 8 vertex buffers.

Measured after on the PC (30 Dec, Chrome's WebGPU, Quality kept at Full, two runs of each build): the longest pause was
2.9 and 2.4 s before, 1.1 and 0.8 s after. Moon rocks match in place, shape, colour and light (to the pixel in WebGL2 at
midday), trees and grass look the same at dusk; plants in daylight were not compared. A pit far off is there all the way
down in the last 20 s, and nothing appears or jumps after landing.

**The ship picture on a ship's card was left as it is.** Each opening makes a canvas and builds 15 programs. Most of
their cost is writing the shaders' text, and that would not be saved by keeping the canvas: a ship's painted materials
are made for each showing. What would be saved is WebGL2's wait for the link check, about 0.15 s an opening, and nothing
in Chrome.

## The empty ground in True, 30 Dec 2026

- In WebGL2 on the RTX 4070 the ground was an empty page for about 19 s after True was asked for, while its shaders were
  built. `gpu.ts` already put plain balls on a canvas with nothing on it; the ground had no such thing. Now the tiles' own
  ground stands there in its own colour, under a sky of one colour (none where there is no air), and follows the eye until
  the first True picture is whole (`drawPlain`, `gpu-surface.ts`). A canvas that has a picture keeps it, as before; one
  whose size changed has lost it, and gets the plain ground.
- `aurora.e2e` read only the words and passed over the empty page. It now looks at the ground within 5 s of True and at each
  heading. Seen red with the plain ground taken out and the shaders held back.
- Trees near a landing: the ground was cleared for a size guessed from the lander's weight when that came before the ship's
  own shape, and is never laid again for a smaller one, so 8 trees came and went from run to run. The guess is no longer
  used while the shape is being read (`craftDue`, `Surface.svelte`). Read in the code; the unlucky order was not caught in a run.
- Checked here on a software device, which builds its shaders in line, with the wait put in by hand. Owed: seen on the PC.

## Players told late where the party's ship is, 30 Dec 2026

`party.e2e` went red online on the players' header (15 s after the ship reached Mars). Measured with three copies on two
cores: what the table knows of a place (`look`, `share.svelte.ts`) was read in the kernel's ordinary queue, behind 20 of
the game master's own voyage sums, and took 13 s; the reads themselves take a tenth of a second. They now go first
(`session.urgently`): the longest was 2.2 s in nine runs, one sum already under way, and all nine passed. What each
audience is told is unchanged; only when it is asked.

That was not the whole cause: the same line went red on PR 1522 with it in, on a main that had each audience's own copy of the
campaign (SV8). What a screen is told waits for its copy, and the copy (`audience_copy`) was still asked for in the ordinary
queue, behind the same sums. It now goes before what is queued there, and after anything the game master is waiting on
(`#ahead`, `session.ts`; checked in `urgent-lane.test.ts`). From the last press to the header, three copies at once: on four
cores 3.2, 8.5 and 8.1 s before, 2.3, 2.6 and 2.7 s after; on two cores 14.4, 18.8 and 3.1 s before, 6.0, 4.1 and 5.2 s after.

## Every ground shader in True was written out twice, 30 Dec 2026

The 32 s of the empty ground were one program's link, the land's. Its text held the whole colouring twice, some 3,150 lines
in each branch of one `if`: `through` in `gpu-weather.ts` ended in a `select` (under the cloud deck, or over it), and three.js
writes whatever a `select` is the first to ask for into both of its branches. What it was handed is a surface's finished colour,
so the lander, rocks, plants, standing rock and sheets had the same. The colour, the deck and the murk are now kept in variables before the choice.
Letters in each fragment text at the aurora test's site: the land 361,000 to 209,000, the lander 335,000 to 184,000, standing
rock 262,000 to 156,000, the far sheet 207,000 to 118,000, plants 160,000 to 106,000. The light is the same to the last bit
in 1.18 million values under, in and over thin, thick and no cloud, with and without rain. `weather-light.e2e` now counts it
(red before). Owed: how long the link takes now, on the PC.

**The rule:** before a `select` (or `If`), keep in a variable (`toVar`) anything long that both sides use.

## A wood of the wrong trees stood first, 31 Dec 2026

On the PC in WebGL2 at the aurora test's site a trunk stood across the picture for 3 to 4 s and went. Plants are placed by the
world's place seed, which comes with the ground's own read (`read_ground_character`); until then the ground was planted from a
stand-in, a hash of the world's address, so all of its trees were others, and were swapped when the read landed. Seen in two
runs there; the camera and the lander had not changed. Now no plants are laid before the read, as no rocks are. The ground
also says it is waiting as soon as its fine tiles are here: between those and the read, while the caves are surveyed, it was
laid once more, rough and wooded. `aurora.e2e` asks for no early plants; with the read held back 70 s here, it was red on the
old page and is green on this one. Seen on the PC: the trees come once and stay.

That alone put the first real ground back by some 6 s there: the plants' shaders were then asked for only when the wood was
planted, and the first whole picture waits for every shader in it. So while the read is awaited the ground is handed the
plants to come (`living_next`): none stands anywhere, but a mesh of each part with nothing in it is in the scene, and
three.js builds its shader with the land's (`standBy`, `gpu-plants.ts`). A mesh with nothing in it never holds a picture
back. `plants-same-place.test.ts` checks that every shader the wood needs was asked for before it stood (red before); in the
page, with the read held back, they are asked for 80 s sooner. Seen on the PC: asked for with the land's and ready 7 s after,
where they came at 20.6 s.

## The ground's shaders were prepared too late, and for the wrong size, 1 Jan 2027

On the PC in WebGL2 the prepare-ahead worker built the ground's shaders about 35 s after the page had needed them, and only
at Light. `groundTier` (`stage/warm-page.ts`) asked for the device's speed under the backend `readCapabilities` names
(WebGPU, whose adapter is there), where the views draw in WebGL2 and had measured under that: the speed was never found, and
it then listened for a measuring long over, for its full 20 s. It now takes the speed this page has, or one kept from before,
with the backend it was measured in, and waits on the measuring itself when one is under way (`speedSettled`, `device.ts`).
`device-speed.test.ts`; the old wait ran out in the first two of its cases. In Chrome with WebGPU the two agree, so only
browsers that fall back to WebGL2 gain. Seen on the PC: 1 ms in place of 20 s, and the ground prepared at High.

## The ground fell to Light before its first picture was ready, 2 Jan 2027

With the plants' shaders early, the first real ground still came at 41 s (two landings, RTX 4070, WebGL2). The ground fell to
Light at 22 s, 1 s before the last of its shaders at High was ready, and then waited 18 s more for Light's own land shader.
The card took 3 ms a frame; the frames came every 34 to 44 ms, and what they drew was the flat stand-in. A moving frame drawn
while its shaders are still being built is no longer judged on a device measured quick, nor are the slow frames just after
(`standsIn`, `true-run.ts`; asked in `stage.ts` `tick`). A whole picture that stays slow is lowered as before, and a slow or
unmeasured device gives way at once as before. Checked in `true-run.test.ts`. On the PC, three landings: the first real ground
at 25.3, 26.7 and 29.6 s, its trees with it, and no step down in the whole run.

Its frames still came every 38 to 50 ms with the card at 5 to 8, so a few seconds of turning the view would have lowered it
after all. A third of the page's work was `airUnderDeck` (`ground-weather.ts`), the air between the ground and the cloud,
worked out some five times a frame for the eye and for the ground: 10 ms of each. It is now kept until the eye rises or the
cloud changes; what it gives is the same to the last bit.

The land's shader text is a third longer than on 30 Dec (209,000 to 283,000 letters), much of it the rain shafts and the cloud
tops. Built on the RTX 4070 with either or both cut out it took 7.6 to 9.7 s, and 6.6 and 10.4 s whole: no clear saving there.
The last shader the first picture waited for was the standing rock's and cave faces', 7 s after the land's: asked for only once
they are known (about 15 s). On a device measured quick an empty mesh now has it built with the land's (`gpu-standing.ts`, as
the plants'); a slow one is left as it was, for most grounds have no such rock. Seen on the PC,
two landings: the first real ground at 19.7 and 17.9 s with its trees, and 20 s of turning the view at 16.8 ms a frame (38 to
47 before), no step down.

The ground in `aurora.e2e` still stayed at Light on the PC. A page measured its speed for one kind of drawing only, and True's
preparing had asked first, for WebGPU; the view, in WebGL2, was told for ever that its speed was on the way. Each kind is now
measured once, one after the other (`deviceSpeed`, `device.ts`; `device-speed.test.ts`, red before). Not yet seen on the PC.
