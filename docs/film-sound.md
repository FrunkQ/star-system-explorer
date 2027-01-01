# A film's soundtrack

Every True view of the app has its own sound, worked out from the figures the picture is drawn from. A film uses the
same code, so it sounds as the app does for the same flight and cameras. Nothing is placed by hand, for any film.

## From a film script

```js
import { FilmSound } from "./film-sound.mjs";

const sound = new FilmSound(page);          // one for each take
// ... for each picture, once it has been drawn:
await sound.take(second_of_the_film);
// ... at the end, once the video has been made:
sound.save("DIR/film", length_s, "DIR/film.mp4");
```

`save` writes `film.heard.json` (what was heard at each picture), `film.wav`, and puts the sound on the video. Leave the
video out to have only the sound. `takeoff-film.mjs` and `landing-film.mjs` already do this for every take.

When the sound code has changed, or to hear a film again without filming it:

```
node scripts/trailer/film-sound.mjs DIR/film.heard.json --video DIR/film.mp4
```

It runs in Node with no browser. A minute of film takes about ten seconds.

## Giving a new view its sound

A view says what is heard with `hearHere(...)` (`packages/sound/src/here.ts`), once, and its `now()` is asked twenty
times a second. Everything below is a figure the view already has; there is no list of sounds to choose from.

| Figure | What it does |
| --- | --- |
| `air` | The kernel's air at the place (`weather { want: "sound" }`). `NO_AIR` where there is none. |
| `craft` | `landerSound(...)` or `rocketSound(plan)` (`craft-sound.ts`): engines, size and hull from the design. |
| `flight.heard` | `aboard`: through her frame. `alongside`: a camera that flies with her. `ground`: one that stands, and hears her late by the distance. |
| `flight.at`, `flight.ear` | Where she is and where the listener is, metres in one frame. |
| `flight.who` | Which part of her flies by itself, when a shot watches that (a stage on its way home). |
| `flight.thinner`, `flight.ear_thinner` | The air's density at each, over the ground's. |
| `flight.burn` | What each engine group gives, 0 to 1. |
| `flight.knocks` | Goes up by one as something parts, lights, cuts out or touches down (`climbKnocks`). |
| `rate`, `eases` | How fast the picture's time runs, and how much of that is the flight's own clock slowing into true time. |

## The rules (Alex, 30 and 31 December 2026)

- A camera outside hears only what the air between it and the craft carries. Near vacuum is silent.
- On board, engines, partings and creaks come through the frame, air or none.
- A fast forward is silent. A landing's clock, which only slows into true time, keeps its sound (`heardAt` in `here.ts`).
- All sound comes from the figures. Levels that are taste and not physics are one set for everything (`LEVELS` in
  `flight-mix.ts`, `WEATHER` in `listening.ts`, `CRACK` in `flight-synth.ts`, `ROOM` in `sound-desk.ts`) and are listed
  in the fudge register under FS2.
