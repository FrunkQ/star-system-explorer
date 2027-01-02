# SEA1: moonlight, stars and auroras in the sea

Alex, 2 Jan 2027: "our oceans reflect and refact - we would see moon light in it?", then "Yes, definitely add that. It'll look beautiful." Thread "Reflect moonlight and auroras in seas".

## What the sea did
- It mirrored the day's sky and the star. At night it mirrored nothing: no moon, stars, galaxy or aurora.
- The star's path was a narrow lobe of set width. It carried about eight times too much light and took no notice of the wind.
- Players' screens had no moonlight on the ground or the water.

## What it does now, on any world with a liquid on it
1. **One law for every light** (`sea.ts` `seaGlint`, drawn by `sea-node.ts` `seaGlintNode`): the star, its companions, moons and planets each lay a path by the slopes of the waves (Cox and Munk 1954), the liquid's own reflectance and the waves that hide each other. How rough the sea is comes from the kernel's `sse.light.sea_glint`. A bright light is never looked for by name: the four that shine most are used.
2. **Ripples and glitter** (`RIPPLES`): the slopes finer than the drawn waves are drawn as ripples and a grain, so a path breaks up into sparks close to and is smooth far off. What is not drawn widens the glint, so the light is the same either way.
3. **The night sky in the water** (`gpu-sea-sky.ts`): stars, the galaxy's glow and auroras are drawn into a small picture and read over the spread of the waves. It is drawn only at night, in True, with water in view.
4. **Cloud** hides each from the water as it hides it from the eye (`weather.through`, `weather.clearAlong`).
5. **Players' screens** work out the same moonlight (`ground-worlds.ts` `ballLight`).

## Evidence
- `sea-sky.test.ts`: the glint matches the globe's from high up, never sends back more light than lands, and makes a path long toward the eye and narrow across it; the ripples keep the sea's whole slope; the small picture holds all the stars' light.
- `tests/ui/sea-sky.mjs`, run at the end of `weather-light.e2e.mjs`: the small picture is the right way round; a moon's path points at the eye and is nowhere else; an aurora greens the sea.
- Pictures: project files `sse4/handover-screens/SEA1-screens/` (before and after for the aurora and the Sun test scene; the Moon after only).
- Cost on a software card at 480 by 320 with the sea over half the view: a frame takes 6% longer by day, 26% with a moon and stars, 20% with an aurora. Not yet measured on a real card.
- A landing at 12.9 km ran slower on the PC joined than with the clouds alone (2 Jan 2027: 40 to 60 drawings a second on the RTX 4070 against 60). In software the two versions' scripts differ by a few per cent, so the cause is not found here. Mended on the way, about 0.5 ms a picture: the water's sky is drawn again only when it has changed, or while a resting picture is averaged; an aurora's brightest place is looked for only for a long exposure; its ovals are sorted once; a star's colour is worked out once.
- Looked at in the app (WebGL2): the Moon off Florida, the aurora of 4 August 2026 on Hudson Bay, and Titan's methane sea by day.

## Not done
- A moonlit sea on a world other than Earth, and a players' screen by moonlight, were not looked at in the app.
- From orbit, a world's seas glint only in its star's light. Moons, planets and auroras leave no light on the night side seen from space.
- The roughness is the year's mean at the world, not the hour's wind at the place. That needs a field on the kernel's answer, and moves a core golden.
- Rows in the fudge register: `SEA-ripples-and-glitter`, `SEA-year-mean-wind`, `SEA-small-sky-picture`, `SEA-four-sky-lights`.
