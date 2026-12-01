# GW3 the front page (guided walks, part 3)

Track GW (`status/guided-walks.md`). Thread "Build guided walks for the front page", 29 Nov 2026. Alex's rulings: the proposal "Start sheet rethink", "Yes to all" (29 Nov 2026 21:48 UTC).

## What it is
- "What it can do" is the new ten, grouped by desk with the toolkit first: Edit (Build a ship, Build a world), Play (Run a game, Plan a trip, Find tonight's story, Land on a world), Explore (Age the Sun, Send a postcard, Zoom all the way out, Ask why). Each entry carries `desk` and `walk` in `start.lines.json`'s atlas. An entry shows only when its `needs` are built and its walk can be played, so Find tonight's story stays off until Stories reads the Solar System's facts (GW2 fault 1): nine show today.
- The first press of an entry plays its walk (`{ walk: id }`, a new kind of start action). Once walked or left, the entry opens its thing directly and shows "Walk me through it" beside it. Grow a new system (Begin) walks the first time too.
- Every option opens in the Solar System unless a campaign is open: with no kept campaign, a verb that opens a place's screen enters the Solar System first. Workshop screens (Ship builder) go to the Workshop.
- The 42 lines were checked against the build. Reworded where they promised more than the app does: "Set a mass and an orbit" (the air, oceans and seasons do not all follow yet), "Age the Sun" (Earth's fate in a look-ahead is not modelled: TP11 part 2), "Follow one world back" (no per-world history view: now "Grow a system and read how each of its worlds came to be"), "What if Jupiter were closer?" (no example branch: now Mars on the Build desk with Undo). Held: two lines about Stories in the Solar System (`stories-sol`) and one about examples (`examples`). Lines whose thing has a walk open the walk, so a line and its atlas entry teach the same way.
- The desk names in the groups are Edit and Play now; the app's bar still says Build and Run until GW4.

## Checks
- `ui-contract/test/start.test.ts`: the ten grouped by desk, each with a walk that exists; the line-thinning test follows the walk key.
- `tests/ui/start.e2e.mjs`: nine verbs and the per-desk counts; the first press of Plan a trip walks it in the Solar System; Leave; the second press opens Route; the Grow door walks.
- The desk ledger counts `desk ===` as a desk test; the atlas grouping compares an entry's label, so it destructures (`({ desk: group }) => group === g.id`) and the ledger stays at none.
- Screens: `sse4/handover-screens/GW3-screens/` (front page and the Plan a trip walk, desktop and phone).
