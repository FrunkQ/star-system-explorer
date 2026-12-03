# The start sheet's ten, and a guided walk for each

**ACCEPTED by Alex 29 Nov 2026 21:48 UTC ("Yes to all")**, with his steers of 21:43 to 21:48 in section 6, which win
where the rest differs. Written by the thread "Rethink the front page options" (design only). It replaces the list of
ten in `SSE4-top-level-ui-and-onboarding.md` section 3.1 item 2; the rest of that note stands, and its sections 3.2
(tours) and 10 (the animated guide) are the mechanism the walks are built from.

Builders: "Build guided walks for the front page" (the guide system, the walks, the new sheet) and "Unify the lens
system" (one lens for every view and photo). Proposal page with the mock-up: project files
`sse4/mockups/start-sheet-rethink/start-sheet-rethink.html`, screenshots `sse4/handover-screens/START2-screens/`.

## 1. Why

Alex, 21:30: "have a fresh think of the 10 options on the front page now against what we can do... and what we can
show... where is 'build a ship'". The ten were chosen on 21 Nov, before the ship builder, the broker and Look ahead.
Alex, 21:44: "For each of these we need guides to walk the user through. Get the main [features] in their head. They
can find the others by exploration and hopefully our UI guides them enough to explore." So the ten exist to teach
the main features by doing them. An option never promises what the app does not do.

## 2. The ten, grouped under the desks

The desks are named Explore, Edit and Play on the sheet **and in the app**: Build becomes Edit and Run becomes Play
(this reverses the three-modes ruling of 25 Nov that kept Explore, Build, Run). Toolkit first.

| Desk | Option | Hint | Opens |
|---|---|---|---|
| Edit | Build a ship | Snap one together, or have the broker build it for you | Workshop, Ship builder |
| Edit | Build a world | Set a mass and an orbit; the climate and seas follow | the Edit desk on a world |
| Play | Run a game | Share a players' screen that fills in as they explore | the Play desk |
| Play | Plan a trip | Courses by time, fuel and radiation dose | Route |
| Play | Find tonight's story | What is unusual in this campaign, and why | Stories |
| Play | Land on a world | Pick a spot, fly down and walk about | Land |
| Explore | Age the Sun | To red giant, then white dwarf, and what it swallows | the Solar System, Look ahead |
| Explore | Send a postcard | A world's portrait, sent as a link that opens it live | a world in True, then Postcards |
| Explore | Zoom all the way out | Past the galaxy to the cosmic web | Out to the galaxy |
| Explore | Ask why | Tars answers from the physics in view | a world's card, then the agents |

Off the ten, kept on the rail and as headline lines: Cut a world open, Look out of the window. See in other light is
a step in the postcard walk. Follow life returns after oxygen history (F2, F3) and dials on the Life board.

Rules accepted with the list:
- Every option opens in the Solar System unless a campaign is already open, so "Start here" and the options agree.
  (Found: nine of the ten opened on whatever was loaded, the sample K dwarf on a first visit; the headline "How long
  to Mars?" opened Route in a system with no Mars.)
- Text entries, no picture on each; the picture arrives on the press.
- "Grow a new system" (a Begin door) gets a walk as well.
- All 42 headline lines in `start.lines.json` get the same honesty pass; a line that over-promises is reworded or held
  back by `needs` (seen: l22 "watch what happens to Earth", l28, l33, l5).
- The sheet cannot open a Workshop screen yet (`fromStart` sends a `screen` to system scale); it needs that.

## 3. The walks

A walk runs on the real app, four or five steps, one line of caption each and "your turn". It runs the first time an
option is pressed; after that the option opens the thing directly with "Walk me through it" beside it. The steps
below were written from the code and designs, not pressed on the live app: **walk each on the live app when writing
it**, and where a step does not work, that is a finding for the owner of that screen, not something to write round.

| Option | The walk | What it teaches |
|---|---|---|
| Build a ship | Open Workshop, then Ship builder. Press "Build it for me" and fill the broker's sentence. Turn the model and open the cutaway. Add a fitting on Fit out. Press "What can it do?". | Workshop, the ship builder, the year slider, verdicts that explain themselves |
| Build a world | Switch to the Edit desk. Pick a world. Drag its orbit outward, or change its mass on the card. Watch its temperature and seas change. Undo. | The desks, selecting, the body card, handles, undo |
| Run a game | Switch to the Play desk. Share, which opens a players' screen. Show the players one world. Step the clock a day. See their screen fill in. | The Play desk, sharing, what players know, the campaign clock |
| Plan a trip | Open Route from the rail. Choose from and to. Compare the courses by time, fuel and dose. Keep one as a voyage. | The instrument rail, Route, Voyages |
| Find tonight's story | Open Stories. Read why one find is unusual. Go there. Bookmark the place for the session. | Stories, travelling to a place, bookmarks |
| Land on a world | Right-click a world and choose Land. Pick a landmark. Fly down. Walk about and change the view style. | The object menu, Land, view styles and True |
| Age the Sun | Open the Solar System. Press Look ahead. Drag its scrubber through red giant to white dwarf. Keep it as a what-if, or throw it away. | The time ruler, Look ahead, what-ifs |
| Send a postcard | Look at a world in True. Switch the light (the lens) and see it change. Take the photograph of what is on screen. Keep it as a postcard. Open Postcards, write on the back, and copy the link. | True, the lens, photographs, Postcards, sharing by link |
| Zoom all the way out | Step Out to the galaxy, to Galaxies nearby, to the cosmic web. Step back In. | The place line and the scales |
| Ask why | Pick a figure on a world's card and press its why. Follow it to the physics block and its paper. Ask Tars a question. Change the depth from Curious to Science. | Every number has a reason, depth, Tars, the Physics screen |

Left to exploring (no walk): the Atlas, packs, Traveller sectors and codes, Roll call, Cutaway, Life, Sizes, Hazard
map, Sky from here.

## 4. The guide system

Designed, not built. `SSE4-top-level-ui-and-onboarding.md` section 3.2: a tour is an ordered list of place marks with
captions; section 10: a step is data (target control, gesture, values, caption), shows the gesture once on the real
control and then says "Your turn"; nothing is blocked, and Next, Back and Leave are always there. The place mark is
built (`sse.bookmark/1`, `ui-contract/src/bookmark.ts`). Tours and steps are that note's stage 5; nothing of them is
in the app (`needs: ["tours"]` is held back in `start.lines.json`). It is one system with each walk as data, so it is
built once, first; the sheet changes when the walks exist, so no option arrives without its walk.

## 5. What the ten must not offer yet (checked on main 53923225, 29 Nov)

| Would read | Waits on |
|---|---|
| Fly a ship | Ship flight TV1, TV3, TV10, TV14; CM3, CM5, CM6 |
| Watch a star feed its partner, and novae | BX8 pictures. The physics is on main (BX4: novae, type Ia, X-ray binaries) |
| Watch a Cepheid beat | PR 780 (XO19) merged, and a star to open it on: no catalogued star reaches the range |
| Supernova flashes on the maps | The flash layer and its event read |
| Historic spacecraft in 3D | The historic craft track (paused by the systems audit) |
| Follow life | F2, F3, then dials on the Life board |
| Age the Sun and its planets | TP11 part 2: a look-ahead snapshot still moves orbits only (part 1, PR 789, ages the star and warms the worlds when the campaign date moves) |

## 6. Alex's steers, in his words (they win)

- 21:43: "Take a photograph -> send a postcard?" Done: the option is Send a postcard.
- 21:44: the guides steer quoted in section 1.
- 21:45: "Roll in see it in another light as that can be built into the take a photo for their postcard workflow and
  tests whether that works for actually works for a user". It tested it: a world's globe is drawn in visible light and
  Mag only, and a globe postcard taken in another band reads "The globe is drawn in visible light for now"
  (`shell/src/postcards/still.ts` `lookBlocker`). Accepted: the globe draws the other light bands before the postcard
  walk ships.
- 21:48: "I feel a photo is just the current view on the main GM screen under real mode. Could it be anything else?
  and that can be seen under any lens - we need to unify our lens system. I think it has splintered". So a photograph
  is whatever the main screen shows in True, under whichever lens is on, not a function of one view (today it lives on
  the world's globe, `views/body`). The thread "Unify the lens system" designs one lens for every view and photo; the
  postcard walk follows that design.
