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

## Mended after the jungle landing (1 Jan 2027)

"Build the jungle drop" measured its landing against the mix Alex approved. Five faults, all general:

- **Wind drowned the ground** in a storm of 21 m/s. It now plays at a quarter of its true range, about 11 dB under the
  engines there, and a breeze is still heard.
- **No trees were ever heard.** The view asked the map of plants in metres where it counts in its own steps, so it
  always missed. `GroundClipmap.woodsRound` asks for what grows round the ear, a ring to each doubling of distance.
- **Thunder came late to a falling ship.** A flash now waits and is heard when its sound has come the way to where the
  ear is by then: she falls kilometres meanwhile, and a cut moves the ear at once. Through a hull it is louder.
- **Creaks rang on after a cut outside.** A made sound may say it is heard only aboard or only outside (`only`).
- **The close strike** stands about 7 dB over the rain and trees.
- **The last hard blast was held down** by the cap on a layer's height. An engine opened past its rated push now stands
  out; within it nothing changed, so the Saturn V's engines are as Alex approved them.
- **Nobody could pick out the cooling ticks** 10 m from her. The rain and leaves were as in the approved mix; the ticks were
  about 13 dB under it. They are now level with it, and fade with distance as before.
- **Alex, on hearing it** (1 Jan 2027): "Sound is okay - not really hearing any thunder or the tink-tink at the end - the
  storm is a bit too loud". Rain, wind and leaves are halved, on the ground and on the hull, and thunder is doubled.
- **The app's own master is 0.85**, as a close strike's wave stood 1.2 dB over its samples.

Checked: `flight-sound.test.ts` and `woods-round.test.ts`; the woods in the running app at the film's own place.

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
