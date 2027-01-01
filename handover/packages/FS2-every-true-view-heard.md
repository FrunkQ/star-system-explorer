# FS2: every True view heard

Alex, 31 Dec 2026: "all real shots should have audo in game"; "this all needs to obe proc genned and ALWAYS be done
right - not manually manipulated and added"; "we want general reuasble systems".

## What was built

- **One sound engine** (`packages/sound/src`), for any craft, world and air. `flight-laws.ts` says how loud each source is
  at each pitch, `flight-mix.ts` turns the moment's figures into one score, `flight-synth.ts` plays it, and
  `sound-desk.ts` mixes it. `listening.ts` decides what is heard from what the view says (`here.ts`).
- **The app and the films run the same code**: in the browser's sound thread, and in Node (`film-sound.ts`). A film script
  adds three lines (`docs/film-sound.md`); the takeoff and landing scripts have them.
- **Three places to listen from**: on board, from a camera that flies with her, and from one that stands. Each hears only
  what can reach it. Partings, creaks and pumps come through the frame, so only on board has them. Outside where the air
  is gone is silent.
- **Fast forwards are silent**; a landing's own clock, which only slows into true time, keeps its sound.
- **On by default.** The speaker is a one-press mute. A browser gives no sound before the first press of anything, so it
  starts there. The planets' tones and captions are off until asked for, in the same panel.
- **Players' screens** work out their own sound from the same figures. Where several windows are open on one computer,
  one plays.

## Not in it

- Cameras in space are all outside the craft, so they are silent, as they should be. A view from inside a ship between
  worlds would only have to say `heard: "aboard"` with `NO_AIR`.
- The laws are TypeScript, not kernel blocks, so they can not yet be opened and changed on the screen. That is owed.
- Pings of the ship's screen and rain turning to steam on hot engines (Alex, 30 Dec 2026) wait for his ear.

## Traps

- Node runs these files as they stand: no enums, no parameter properties, and imports name their `.ts`.
- Nothing from `ui-contract` may be imported by `sound-desk.ts`: it is the sound thread's file, and grew thirtyfold.
- Loudness of 0 divides by 0 in the shaper; one NaN silences the whole desk until it is opened again.
- Judge crackle by the skewness of the wave (over 0.4) and of its slope (over 3), not by its peak.
- Nobody but Alex can hear it. Estimates and levels: fudge register, FS2.
