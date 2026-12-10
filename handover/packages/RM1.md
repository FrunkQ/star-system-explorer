# RM1: cloud decks drawn no finer than a pixel, with relief and their own light

Render-mining note items 1 and 2 (project files `sse4/audits/sandbox-engine-render-mining-2026-12-09.md`), thread
"Give clouds relief and clean detail", 9 Dec 2026. Written fresh from the note and published papers; nothing taken
from the Sandbox-Engine repository. Renderer only: no kernel change, no golden moved.

## What was found

Ladder rung 7 said "Earth's cloud a fine speckle". A browser check drawing the decks at disc size (128 px) against
the same decks drawn eight times larger and averaged down showed the cover pattern's finest octaves point-sampled
into salt and pepper (rms 0.136 against the truth). Fixing that removes the pixel salt, but it is only part of the
speckle look: the rest is the pattern itself, puffs one weather cell (about 4.5° on Earth) and smaller, the same
texture everywhere. Cloud organised into systems is the kernel's job (RC, the storms' folds), not this package's.

## What was built

- `ladder-noise.ts` `octaveKeep`: one rule for fading a noise octave by its size in pixels.
- `cloud-cover.ts` `coverDetail`, `coverShare`, `coverAbove`: the pattern with octaves under two pixels a lattice
  cell faded out, the lost spread taken into the threshold through the pattern's own measured tail, so the share
  drawn is the kernel's cover at every size (unit test: within 0.015 at 100 to 0.05 pixels a cell).
- `gpu-cloud-decks.ts`: uses them; works out the tops' relief, their height and the deck's optical depth per pixel.
- `gpu-shade.ts` `CloudLight`: the deck's own lighting: light on the tops' slope (Mikkelsen 2010 surface gradient),
  the slope of unseen tops as normally spread facets, lit until the star sets below the tops' own horizon, thin
  cloud's forward glow (Henyey-Greenstein excess over even scattering).
- `true-air.ts` `deckHeights`: each deck's base and top, cover-weighted, from the weather contract's `base_m`/`top_m`.
- Browser checks in `tests/ui/deck-folds.e2e.mjs` (same CI step, no CI change): detail at disc size (correlation,
  contrast, rms, bias against the 8x truth) and light past the terminator. Both seen RED with the renderer change
  removed (rms 0.136; exactly 0 light past the terminator) and green with it.
- Fudge row `docs/fudges/0260-light-rendering-and-sound-1-fudges/rm1-cloud-top-relief.md`.

## Gas giants

Not on this path. A giant's face is its decks baked on the processor into one picture (`true-air.ts` `trueGiant`),
not the GPU deck shader, so neither the pixel rule nor the relief reaches giants. The same helper and lighting could
serve giants once their decks are drawn by the GPU (RC4, one roll for giants and rocky).

## First PC look (10 Dec, RTX 4070) and the fix

The first cut blew every cloud out to white, night side and crescent included, at any exposure. Cause: with the
clock stopped the decks got no time, so gpu.ts gave them radius 1 m, and the tops' 12 km heights became 12,000
radii: lit from everywhere, with enormous slopes. Headless checks missed it because they always gave a radius. Fixed
twice over: `true-body.ts` always hands the decks the world's radius, and the deck leaves its heights out when no
radius is given. The browser check now also draws with no radius and holds the night side black (0.82 before the
fix, 0 after). The PC also found angular black shards in Earth's cloud layer seen from the Moon (272 mm); they are
on main too (older than RM1). Cause: depth precision. The cloud shells sit 0.2% of a radius over their ground on
the same mesh; with the views' near plane at 1e-3 and the world sixty radii off, the depth buffer cannot separate
them and the ground wins triangle by triangle (hence straight edges and the pole fan). Fixed with `overGround`
(gpu-cloud-decks.ts): the deck, the haze layer and the air filter are pulled a few depth steps toward the eye. The
browser check `farCheck` draws that case: 5% (WebGL2) and 13% (WebGPU) of the disc were holes before, 0 after.

## Honest limits

- At true slopes the relief barely shows at whole-disc size (tops vary by kilometres over puffs tens of km wide); it
  shows close in. The lit band past the terminator is faint (about 0.3% of full white in the check). An exaggerated
  relief, like the ground's raised relief setting, would be a separate choice for Alex.
- The tops past the terminator are not reddened by the long path through the air (the air's transmittance table
  is not in the deck's lighting). Follow-up.
- Seen only in headless Chromium (WebGL2 and WebGPU on SwiftShader). Needs a look on the PC's GPU.
