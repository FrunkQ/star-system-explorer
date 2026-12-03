# Y5i: the starry backdrop behind globes, cheap to turn

Owner thread "Build the shared starfield backdrop", 3 Dec 2026, from the coordinator: the background-pictures thread
found the backdrop repainting up to 1400 pixels on the main thread on every small turn, a suspect for
`aurora.e2e.mjs:71` timing out with the page frozen. Alex's rule: snappy everywhere, a click answered in under 0.2 s.

## Measured (headless Chromium, software WebGL, Sol, Earth's Body screen)

- The first picture with the Milky Way took **774 ms** in one task: the dome's levels sorted all 131,072 texels three
  times over (`longDome`) and once more (`brightest`), and the glow was looked up for every texel.
- Each repaint at 640 pixels took about 30 ms; a spinning globe asked for one every frame.

## What changed

- `sky-dome.ts`: the exposure's levels come from a log-spaced histogram (`quantile`, 2048 bins, O(n), no sort); the
  glow is sampled every fourth texel and laid between bilinearly (its own pixels are five texels across). Node: the
  bake 260 → 30 ms, the long dome 31 → 20 ms. In the page the first picture with the band is now about 150 ms.
- `SpaceBehind.svelte`: at most one paint a frame; while the globe turns, a 320-pixel picture at most every 66 ms; one
  sharp picture (at most 1024 pixels) once it has rested 250 ms. The canvas carries `data-paint-px`, `data-paint-ms`
  and `data-paints` for checks.
- With PR 952 (sky reads behind clicks) on main, `aurora.e2e.mjs` passes locally; it failed locally on main before
  that, at the same line as on CI.

## Checks

- `sky-dome.test.ts` and `space-behind.test.ts` pass unchanged (the light is kept within 2%, the floor and gain tests).
- `aurora.e2e.mjs` locally: ok.
