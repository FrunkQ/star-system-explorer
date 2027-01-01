# GV8: ground made ahead of whoever moves

Thread "Model Mars rovers and future vehicles", 31 Dec 2026. Alex: "The speed up in render may allow teh world to be created ahead of us".

## Done

- The fence 1.9 km round a landing is gone. The fine ground has a middle, and it goes on ahead of one that walks, drives, flies or sends the
  drone: past 700 m from it, the kernel's tiles, what lives there, its landforms and rivers are read for a middle 1 km further on, and laid under the
  ground that is drawn. What was drawn before stays, the same numbers in the same place (`GroundClipmap.feed`).
- One going too fast for it slows, says "The ground ahead is still being made", and goes on when it is there.
- It ends 60 km out (a fiftieth of the radius on a small world), or where the kernel knows the ground less well than at the site.
- Players' screens lay their own.

## Where

- `packages/renderer/src/ground-ahead.ts` (pure: when, where to, when to slow), `ground-clipmap.ts` (`feed`, `middle`), `surface-patch.ts` (`about`),
  `Surface.svelte` (`lookAhead`, `goOn`, `layAhead`).
- Tests: `packages/renderer/test/ground-ahead.test.ts`, `ground-clipmap.test.ts`, `tests/ui/flying.e2e.mjs`.
- Fudge: GV8-ahead.

## Owed

- The sun, sky and weather are the site's all the way out. What was built near a place far from the landing is not looked for on the way.
