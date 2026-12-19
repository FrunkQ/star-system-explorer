# Status: One frame round every map (track UF)

Owner thread: "Build one frame around every map" (Opus, 18 Dec 2026). Design: `handover/design/SSE4-one-render-engine-design.md` sections 14, 16 and 17 (17, with 17.9 and 17.10, wins over 14.2 where they differ); Alex accepted questions 7 to 23 on 18 Dec 2026. Mock-up (a guide, not a pixel spec): https://claude.ai/artifact/K9b2jpbdCRfzjJX8Wq3Fwp.

Only the owner thread edits this file. One row per package; logs in `handover/packages/`.

Files: `packages/ui-contract/src/frame.ts` (the frame's sums and `FrameFill`), `packages/chart-grammar/src/{FrameRail,InfoPanel,ScaleMark,TimeBar,ViewChips}.svelte`, `packages/shell/src/chart/Stage.svelte` (the frame's places when the view's module says `frame`), the time bar in `App.svelte`'s ruler row.

| Package | State | Log |
|---|---|---|
| UF1a The frame's parts, and the galaxy in it | Built 18 Dec 2026: slim tool rail (fixed Measure, Home, Postcards; contextual beneath), info panel closing to a name tab, words and chips line (Style, Seen from, Scale chips opening trays; the camera bar), scale bar (unit ladder Mpc to m, press for the other unit), time bar (typed date, jog to marks, Run latch, sprung shuttle with three rates each way, line of marks; read only on Play). Galaxy chart moved in: its page became the picture and the card. | packages/UF1.md |
| UF1b The level line | Next: eight levels (Web, Filament, Galaxies nearby, Galaxy, Local stars, System, World, Ground) in place of the breadcrumb, the camera marker, one list per level with the ways of looking folded in, Back and forward, More; the old ways-of-looking rail goes | packages/UF1.md |
| UF2 Web and galaxies nearby | Waiting on UF1b | |
| UF3 World, UF4 Ground, UF5 Players and phone | Waiting | |
