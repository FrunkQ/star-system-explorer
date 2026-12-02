# PQ4: haze in the picture

Track PQ (picture quality of worlds), plan `handover/status/picture-quality.md` (guide thread "Investigate why worlds
look blobby"). Builder thread "Draw worlds with their real brightness and haze", 1 Dec 2026. VP-A5 for system True.

## What changed

- **The air's rim** (`air-luts.ts`, `gpu-air-shell.ts`): the shell now carries the weather's haze beside Rayleigh
  scattering. Its optical depth is the mean over the weather op's cells, its extinction grey, each colour's
  single-scattering albedo read back from the haze's colour (`albedoOfColour`, as the faces already did), its phase
  Henyey-Greenstein with g 0.7. Both look-up tables and the shader count what scatters and what only absorbs apart.
  The haze is spread up with the gas's own scale height, as the weather op gives no haze height (fudge register).
- **The ground's light through the air** (`true-air.ts` `paint`, `true-look.ts` `filter`, `gpu.ts`): the clouds layer
  now comes with a per-colour filter. The layer's alpha takes out what every colour loses and the filter the rest, so
  C + (1 - alpha) F G is the stack's own C + T G. The GPU multiplies the ground by the filter (unlit, before the
  clouds) and the ground under Titan's haze is lit orange instead of dimmed grey. Removes the "one alpha" line from
  the TA3a fudge row.
- **Words** (`readTrueFace`): a line when a haze is drawn and why it has no height; and, asked by the guide for PQ3,
  a line when a world's open ice is drawn dark by the kernel's dust lag (`lagWords`: mean open ice below 0.8 of its
  brightest), so the app says why Callisto is grey.
- `hazeOf` and the haze key on the shell's tables (`true-body.ts`).

## Gate

`packages/renderer/test/haze-pq4.test.ts` (in `ui:test`, about 25 s). Synthetic: an orange haze of depth 9.6 turns a
blue rim orange and lets under 1% through straight; the layer plus filter equals the face per colour. On the
catalogued Solar System, Titan's rim at two scale heights, read from its own tables: without the haze blue over red
(0.82, 2.6, 9.1, the red-first case), with it red over blue (16.8, 11.5, 4.7). Venus's haze albedo cream
(0.999, 0.997, 0.94). Callisto says its lag line.

## Not done, and why

- Venus still has a blue rim: its shell starts at the ground under 92 bar, but what we see is the air above the cloud
  tops. The general rule (the shell starts at the top of a deck that is complete and opaque, from the weather
  layers' `top_m`) would not cure it yet: the kernel puts Venus's deck top near 13 km, where real cloud tops are at
  65 to 70 km, so tens of bar of air would still lie above it. The remaining blue is the weather's deck height (the
  guide puts that cause on PQ5), and the shell floor rule waits for it. Its haze (depth 0.3) is too thin to hide it. Its cloud pattern needs the Ultraviolet band (LN2).
- Titan's white methane deck under the haze is PQ5.
- No screenshot: cloud sessions draw True blank. Eyeball list for a GPU machine: Titan in system True orange with a
  soft orange limb; its ground under the haze warm, not grey; Venus cream disc (rim still bluish, above); Earth's rim
  unchanged blue.
