# P4a: Copy air and Paste air (first half of parity audit P4, row A8)

Thread "Copy and paste atmospheres between worlds", 1 Dec 2026. Brief: package 2 of
`sse4/designs/SSE4-next-builder-packages-2026-12-01.md` (project files). Alex, 1 Dec 13:36: "keep working to feature
parity on the render and physics system with SSE3 - and push to improve using our new improved systems". Audit
question 3 (answered yes, 1 Dec 10:36): a pasted air carries the gas mix and pressure only, with the temperature shown
as a need, and the same clip works for any world's air.

## What it does

- **Copy air** on the Air box (under the Air handle) keeps the world's air as a clip: its mix by volume, its surface
  pressure (none for a world with no ground, whose mix is its 1 bar level's), and its temperatures at the ground and at
  emission. The clip is kept in the browser (`localStorage` `sse4.air-clip`, format `sse.air/1`) and offered to the
  system clipboard as text, so it crosses worlds, systems and universes. Copying writes nothing to the universe.
- **Paste air from <world>** appears on any other world's Air box where editing is on (Edit, or Explore as a try). It is
  the same one change as "Start from" and a gas-by-gas edit (`commitMix`): every gas of the clip, every gas the world
  had that the clip lacks set to nothing, one Undo. The pressure comes with the clip; a clip from a world with no ground
  leaves the world its own pressure, or gives airless ground the 1 bar level the mix was read at; a giant keeps no
  surface pressure. The box says which.
- **What it needs here.** After a paste the world says, per gas, whether it condenses here as it does on the source,
  and by how many kelvin the world is too warm or too cold ("Methane will not condense here: 160 K too warm (it makes
  cloud on Neptune)"), or that it should take the source's look. Each gas is asked of the kernel's own phase reading
  (`phase_at`, new `Session.phaseAt`) at its partial pressure at the ground and, above 0.1 bar, at the top of the weather
  (0.1 bar, Robinson and Catling 2014; at the warmer of the skin temperature from the kernel climate's emission
  temperature and a dry adiabat). The condensation temperature is found by bisection on the phase reading. Fudge row
  AIR-PASTE-1. The words go with an Undo.
- The Air box's old note ("does not change the climate yet") was out of date: the climate reads the mix (SOL5) and so
  does True's air. It now says so.

## The three Portraits faults

All three were already dealt with before this package started, so nothing was changed for them here:
(a) the canvas over WebGPU's 8192 px limit and (b) surface reads stopping at 38 of 43 were fixed on main in 3f64cd5e
(PQ1 fixes, log in `PQ1.md`); (c) the arrow keys not turning the system view's camera is fixed in open PR 830 (FC1,
`windowKey` in `System3D.svelte`), which this package keeps clear of. Portraits at device scale 2 needs Alex's GPU to
see (cloud sessions draw True blank).

## Checks

- Unit, `packages/ui-contract/test/air.test.ts`: the clip and its read-back, the paste's three pressure cases, the two
  levels (Titan's top 69 K against 70 K measured, absolute), the bisection against the sheet's methane vapour curve,
  Neptune's air on Mars (methane too warm by 150 to 170 K, absolute) and the too-cold case. Seen red with the skin
  floor removed from `airLevels`.
- Browser, `tests/ui/editing.e2e.mjs`: Copy on Mars writes nothing and keeps Mars's clip; a Neptune clip pastes onto
  Mars as one change, Mars keeps its pressure, the box says methane will not condense and by how much (100 to 250 K),
  and Undo takes the words with the air.
- No press budget changed. No golden moved: UI and the session only, the kernel op `phase_at` already existed.

## Left for later

- The giant gallery's sweep rows (package 8) will use this clip: each row copyable.
- Once P1 (PR 849) has giants' decks condensing from the mix, the fuller answer is the target's own decks read from the
  kernel weather after the paste, compared deck by deck with the source's (the fudge row's replacement).

## Found on the way

`tests/ui/editing.e2e.mjs` is not in CI and fails on main before this package's step, at ED10 part 2 ("Stop suggesting
this": `[data-could-quiet="locked"]` never appears). This package's step was run on the real kernel with that ED10
step cut out of a scratch copy (desk view): it passed, screenshot in project files
`sse4/handover-screens/P4a-screens/air-paste-desk.png`. The ED10 fault belongs to the editing thread.
