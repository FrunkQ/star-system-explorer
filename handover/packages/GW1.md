# GW1 the guide system (guided walks, part 1)

Track GW (`status/guided-walks.md`). Thread "Build guided walks for the front page", 29 Nov 2026.

## What it is
One small system for walking a person through the real app, with each walk a data document (top-level design 3.2 and 10).

- **The document** `sse.guide/1` (`packages/ui-contract/src/guide.ts`): id, title, summary, where it opens (a start sheet action), `needs`, steps, and an end line. A step is a caption (one or two sentences, checked), a target found the way a person finds it (role and words, or a CSS selector, optionally `within` a part), a gesture (press, drag with `[dx, dy]`, or none), the "Your turn" words, a done condition (pressed, screen, desk, scale, selected, branch, shows, moved: all given must hold), an optional place mark (a bookmark, so a walk can be a tour of saved places), and `needs`. `checkGuide` says in words what is wrong; `guideShown` and `guideSteps` hold back a walk or leave out a step whose needs are not built.
- **The component** `packages/shell/src/guide/Walk.svelte` with `find.ts`: self-contained, it reads the walk, the built set and a `GuideSeen` (screen, desk, scale, selection, branch, date) from App and changes nothing itself. The caption sits beside the control (right, left, below or above, kept on screen; a sheet at the foot on a phone), joined by a curved inked arrow, with the control marked by a dashed inked box. The inked pointer travels to the control and shows the press (a ring) or the drag once, then the caption says "Your turn". The step moves on by itself when its condition holds; a step already done when it begins says "Done already" and waits for Next. Back, Show me again, Next and Leave are always there; the layer takes no pointer events except on the caption, so nothing is blocked. A control drawn late (a screen still opening) gets its gesture when it appears; one not found after 2.5 s says "It isn't on screen here. Next moves on."
- **Reduced motion**: the gesture is still frames (a circle where it starts and, for a drag, a dashed line to where it ends).
- **Walked**: finishing or leaving a walk adds its id to `sse4.guide.walked` on this device (for GW3: first press walks, after that "Walk me through it").
- **Opening one**: `?walk=<id>` opens the walk with no start sheet (useful for links, Tars and support). The start sheet uses it in GW3.
- **First walk**: Zoom all the way out (`documents/walks/zoom-out.walk.json`): the Solar System, out to the galaxy, galaxies nearby, the cosmic web, and back.

## Decisions and deviations
- **The demonstration is drawn, not performed.** The design says the pointer performs the gesture on the real control and the chart responds. Performing a press would do the step for the person, and synthesised drags on canvases are fragile, so the pointer shows the gesture over the real control and the person does it. What the app shows afterwards is then always the app's own answer. Easy to revisit per step if Alex wants the chart to move during the demo.
- **One plain voice.** Captions are in Tars's plain voice; following his humour setting is left for later (it needs a second caption per step or Tars to rephrase).
- **Targets by words first.** A walk names controls by role and words where it can, so Orac can write one and a restyle does not break it; CSS selectors (the shell's `data-` hooks) where words differ between desktop and phone (the place line's parent step is "Galaxy" on a desktop and "‹" on a phone).
- **Tested facts kept honest**: the end line of the zoom walk says Page Up and Page Down work on the Run desk only, because that is where the place line's keys are wired (`nav/PlaceLine.svelte` `stepKeys`).

## Checks
- `node --test packages/ui-contract/test/guide.test.ts`: every shipped walk well formed, named after its file and listed in `guide/walks.ts`; malformed walks say why; held walks and left-out steps; done conditions; name matching; walked list.
- `tests/ui/guide.e2e.mjs` (added to CI): desktop with motion and phone with reduced motion; no start sheet; the caption on screen beside the control, the arrow, the pointer shown then "Your turn", each step moving on by the real press, Back to a done step, Leave, an unknown walk named, walked remembered, no page errors, no phone overflow. `tests/ui/start.e2e.mjs` still passes.
- `npm run ui:check` clean. Screenshots: project files `sse4/handover-screens/GW1-screens/`.
