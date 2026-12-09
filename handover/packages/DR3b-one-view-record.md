# DR3b: one view record and one `go`

Thread "Build the screen command door" (8 Dec 2026). Design: `handover/design/SSE4-drive-api-design.md` section 4.4 and
the DR3b paragraph of section 7. Alex said yes to the design's ten questions on 7 Dec 15:00 UTC (question 9: the door
ships in the page as the person's own seat, every screen command unsettled; question 5: tests use the door only to
reach their start). Inputs from "Review what locks in at launch" (section 3.11, accepted by Alex 7 Dec): keep a view
kind, not the shell's screen key; refuse newer kinds in words; leave room for the universe.

## What it built

- **`ViewRecord`** (bookmark.ts): the one record of where and how. `scope` is the system's full address
  (`u:<universe>/sys:<id>`), so the universe is its first part; then scale, world, `above` (the region above a system),
  a landing site, `instrument`, date, view style, selection and camera. Everything but `scope` may be left out. A
  record with `selected` present is exact: its selection and camera are set, not kept.
- **`sse.bookmark/2`** is a kept `ViewRecord`. `instrument` is now the screen document's own id
  (`sse.workspace.gm.body`, `sse.workspace.gm`), never the shell's key; the shell finds the screen. The shipped postcard
  set (`packs/base-presentation/postcards.json`) and the two browser fixtures moved to it. `bookmarkRefusal(raw)` says
  why a kept bookmark does not read ("made by a newer version of SSE4", "an older kind this version no longer reads");
  the reopened campaign's note and a refused postcard say it. `bookmarkReachable` compares universes: another system
  of the same campaign is reachable now.
- **One `go(record)`** in App.svelte. In order: refuse in words before anything moves (another universe, a system not
  in the campaign, an instrument this version lacks); open the system; set the selection (exact records); scale and
  world (or a region above, or the Workshop); the instrument where the scale has it; the landing site; the date; the
  view style; the camera (exact records). `goBookmark` is gone; `goPlace(p)` is `go(placeRecord(p))`, so a place link,
  the place line, Back and Forward, the view context's `goPlace` and the start sheet's places all go the one way.
- **The table**: `bookmark` became `go` (argument `to`, kind `record`); `place` passes a refusal back. "." runs
  `object.frame` on the selection: exactly the menu's Frame (the camera's frame, turning a flat chart to 3D first).
  Every `object.*` command takes the selection when its address is left out, and refuses what the menu would not
  offer on that object ("Not on The belt's menu"). "Put a ship or station here" decides once, in the table
  (`constructHost`): round the world selected, else the star; `ROUND_THE_STAR` is gone and `openAddConstruct` no longer
  reads the selection itself.
- **`sse.drive(command, args)` and `sse.commands()`** on the page, as the person's own seat. The stability column:
  every command is `unsettled` (left out means unsettled), and `describeCommands` says so.
- **A walk step's place** is a `ViewRecord` (guide.ts), so a tour of places is a list of records.
- **Tests reach a start through the door**: `drive(page, command, args)` in `tests/ui/harness.mjs` throws with the
  door's words on a refusal. Converted: playbook (the Play desk), delivery (the Play desk and the Switchboard in
  front), galaxy3d (the whole galaxy). Each was run with the door not asked and failed (playbook: a click timed out;
  delivery: the Switchboard never came; galaxy3d: the galaxy never drew). kits and landing-table were tried and
  passed without their desk switch, so they prove nothing and were left as they were.

## Gates

- Unit: `npm run ui:test` 1,714 pass, 0 fail (new: "." is the menu's Frame and refuses where the menu would not offer
  it; the construct tool round the world selected, else the star, an object's own menu at the object; `go` takes a
  record and passes the shell's refusal back; every command unsettled).
- `npm run ui:check` clean.
- Browser, Chromium, built shell: bookmarks (now also: from the Solar System the Tarn bookmark opens its own system,
  same instrument; run against the DR3a build it fails at that step, the list stays open), postcards, kits, playbook,
  landing-table, system3d, place, object-menu, by-hand, free-camera, your-systems, walk, delivery, galaxy3d.
- The walk's press budget (`tests/ui/walk.e2e.mjs`) and every real-control test untouched.

## Left for later

- The camera still goes by `workspace.aim`, which each view hands to its own port (PR 1059). Calling the mounted view's
  port from `go`, and waiting for it, belongs with `where()` and `settled()` (DR3c).
- Place links still write the shell's screen key (`~surface`); `placeRecord` turns it into the instrument. Moving the
  link to the document id, and a universe and version in the link, wait for the link review's one parser.
- `at_yr` stays on the record until the time thread moves dates off bookmarks.
- `store-packs/paper-spacecraft/pack.json` holds six tour stops shaped as `sse.bookmark/1` with a `voyage` field and no
  id; nothing reads them yet ("They play once tours and bookmarks are built"). Whoever builds tours rewrites them as
  records; this package left the store pack alone.
