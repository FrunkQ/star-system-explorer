# L1 The photoreal ladder shoot (with V3: every view at every level, and points of interest)

Thread "Shoot the photoreal ladder on the PC" (6 Dec 2026). From the photoreal audit
(`handover/status/photoreal-ladder-2026-12-06.md`, L1 and addendum V3) and Alex, 6 Dec: "we need every view
(diagram/chart, 3d, wireframes (variants too) and real ... At every level"; "shoot some images of cool PoIs or
landscapes as you come across them in these tests".

## What was built
- `scripts/trailer/ladder.mjs`: one command shoots every rung of the zoom ladder in Chart, 3D, Wireframe and True,
  writes `report.json` (drawn, greyed with the button's own reason, failed, empty; the GPU that drew) and a sheet.
  `--against` marks what changed since a run (24 by 24 thumbnail, the postcard shooter's bar). A record, never a gate.
- `scripts/trailer/ladder-rungs.mjs`: the rungs as place links (`#chart/...`), one line each; the descent from orbit
  stays as a `missing` rung so the hole shows. Rungs inside the Solar System are shot before the scales above it,
  because coming back down from the galaxy reopens the campaign on 1 Jan 2000 (the known "Campaign now" fault).
- `--poi`: region scans (GU3d) asked inside the page's own kernel worker (a message to the worker, the shell's own
  route, no hook in the app) list labelled features round a few centres per world; up to a few, notable first and
  one per kind, are shot from the ground and the drone, standing south and looking north (Land faces north).
- Caves: the cave rungs ask the kernel's `survey_caves` for an opening and stand beside it; "inside" walks on and
  says so when this build's caves cannot be entered (they can once GU10, PR 1007, lands).

Why place links and not postcards: bookmarks do not carry a landing site yet (LR5b), so a postcard cannot hold the
ground and cave rungs; the place link is the one saved view every rung has.

## First headless run (cloud, SwiftShader WebGL2, main e1517770): 50 pictures, 22 styles greyed, 0 failed, 18 min
- Greyed with their own reasons: Wireframe everywhere but Sizes, Land and inside Jupiter ("coming with the view
  styles"); World 3D ("the globe is already 3D"); Local stars 3D and True; the sky's Chart and 3D.
- Inside Jupiter draws the same picture in all four styles (the Go down view ignores the style).
- **Land does not follow a new site link once it is open** (a real fault, found by the shoot): linked from another
  world's Land it draws a blank ground with its controls showing; on the same world it stays at its first landing
  and ignores the new site. Opening the same link as a fresh page load lands correctly, so the shoot does that
  (`goTo` in ladder.mjs; it leaves for about:blank first, because a goto that differs only in its hash is not a
  page load); drop that step once Land follows links, so the sheet shows if it comes back. Not fixed
  here (Land belongs to the landing and renderer threads).
- Galaxies nearby in Chart looked empty only because the first crop hid everything but the canvas; its haloes are
  drawn in the page over the canvas. Crops now keep what is drawn over the canvas.
- Earth's region scans found no labelled feature round Iceland, Hawaii or the Grand Canyon.
The real-GPU run on AC-ProArt is the record that counts; its pictures go to project files
`sse4/handover-screens/L1-screens/`.
