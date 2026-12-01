# PQ1: portraits on Sizes

Track PQ (picture quality of worlds), package 1 of `handover/status/picture-quality.md`. Asked by Alex on 30 Nov 2026
("maybe you need a gallery mode on the "sizes" on "real" that lets you see all the close ups together") with the
renderer and graphics made top priority the same night. Built by the thread "Build the world portrait gallery"; the
guide thread "Investigate why worlds look blobby" judges the worlds with it.

## What it is

A **Portraits** button on the Sizes screen, shown whenever the lineup is drawn as globes (3D, True, Wireframe). Pressed,
the lineup gives way to a grid: every one of this system's bodies (the star, the planets and every moon, in the
scene's order), then anything else in the lineup, each at one disc size, side by side. Pressing a portrait selects
that body and opens its card, where the Body globe has the full detail ladder. Pressed again, the lineup comes back.

- **Same size, said plainly.** The grid is not a scale; the note under it says so, and the picture's label reads
  "every body drawn the same size, not to scale". Sizes are still in each label ("0.27 × Earth").
- **Desk 180 px a disc, phone two across** (`layoutPortraits` in `packages/ui-contract/src/compare.ts`). A ringed body
  keeps the same disc and takes a wider cell for its rings; a lump keeps its long end's room; neighbours never overlap.
- **Three-quarter light.** The same light as the lineup's True, from (-0.75, 0.45, 0.6): a phase angle of about 56°,
  so about 78% of each face is lit.
- **Still.** The portraits stand still at the "same" pace, so the one canvas is drawn once and kept rather than every
  frame (Lineup3D's new `still` prop). On the clock with the clock running they turn as the lineup does.
- **No new renderer, one GPU context.** It is Lineup3D with each globe given its own centre height (`Placed.cy`). Faces
  are the same `readTrueFace` at 256 px a face as the lineup, read once per world for the page's life and kept in
  memory only. In True a world shows plain grey until its surface is read (a few seconds each, in turn).
- **Obeys the view controls.** Style (3D, True, Wireframe) and Seen from apply to the grid as they do to the lineup.
  When the one lens lands (thread "Build the one lens system") the grid follows the lens through Lineup3D like the
  lineup does.

## Checks

- Unit: `packages/ui-contract/test/compare.test.ts`, "portraits (PQ1)": one disc size whatever the radius (absolute,
  180 px), inside the width, wrapping into rows, a ringed neighbour never overlapped, two across on a 390 px phone.
- Browser: `tests/ui/compare.e2e.mjs` presses Portraits in True and checks every body is there, every disc is 180 px
  across, the not-a-scale note and no sideways scroll; screenshot `portraits-true-<engine>`. Where the browser has no
  GPU path the step is skipped, as the globe steps are.
- No press budget changed. No golden moved (presentation only).

## Pictures

Cloud sessions draw True blank (software GPU), so the judging shot of all 42 Solar System bodies is taken on Alex's
PC: open the sample Solar System, Sizes, View style True, Portraits, and take a full-page screenshot into project files
`sse4/handover-screens/PQ1-screens/`.
