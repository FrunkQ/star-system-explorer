# WX1, WX2, AS3, AS4: the storm, drawn and heard

Thread "Build the jungle drop". Alex, 25 Dec 2026: "rain is not necessarily water - do liquids justice - shortcuts - not
full modelling but has it bhave as it would do at the speed/liquid", and "as a shader surely?". So the kernel works out a
handful of numbers once for a place and a date, and shaders and samples do everything seen and heard.

## What was built

- **The numbers** (`sse-kernel/src/falling.rs`, five blocks `sse.weather.*`): largest drop the air lets hold together,
  usual drop, falling speed, murk, splash. From the liquid's density, surface tension and viscosity in the sheet, and the
  world's gravity and air. Titan's methane comes out near 1 cm at about 1.6 m/s. They ride in `weather { want: "place" }`
  as `now.falls`.
- **The cloud's base** is where lifted air condenses, not the bottom of its layer. Clouds carry their optical depth.
- **Drawn** (`renderer/src/ground-weather.ts`, `gpu-weather.ts`): one deck of cloud, murk, slanted streaks, splashes,
  wet ground darkened by the liquid's own refractive index, snow. Wireframe draws the streaks in ink.
- **Lightning** (`ui-contract/src/flash.ts`, `renderer/src/gpu-flash.ts`): keyed flashes at the kernel's rate, forking,
  no more than three changes of brightness a second; reduced motion shows a soft glow.
- **Heard** (`packages/sound/src/`): `thunder.ts`, `wind-sound.ts`, `rain-sound.ts`, `hull.ts`, mixed by `ground.ts` and
  made in `ground-worker.ts`. The ground view says what is there (`here.ts`); the sound control plays it in place of the
  planets' tones, with a caption. The picture's flash and its thunder are the same flash. On the way down the hull ticks
  and creaks by the push and heat of the kernel's own descent, and the air roars over it by the wind's own rule.

## Traps

- The light on the cloud is taken at its top. At dusk that is far brighter than the ground's open sky, so the eye must be
  told (`topOverClear`), or the night burns out white.
- A flash is held against its own brightest moment, not the moment's, or its fading tail lasts for seconds at night.
- Rain and lightning run on the page's clock when the campaign's stands still; the sea does not.
- A session opened without the reference pack has no liquids, so nothing is said to fall.

## Not done

Players' screens draw the storm but do not hear it (the landing they are sent carries no air for sound). The hull creaks
only when the sound is switched on (Alex wants it on by default: design 23, with the on-board view). Buffet as a load.
Marks for rain on the Chart. The wet ground has no memory of rain that has stopped.

## How it was checked

`falling_tests`, `ground-weather.test.ts`, `flash.test.ts`, `ground-sound.test.ts`, `ground-built.e2e.mjs`. Looked at in
True on software GL over Borneo by day and by night and over Iceland in snow; sound levels and captions read in the
browser all the way down. Nobody here can hear it. Pictures: project files `sse4/handover-screens/WX1-screens/`.
