# HZ3: the near ground on a real graphics card

**27 Dec 2026.** Renderer only. Found on Alex's PC (RTX 4070, Chrome, WebGPU) while taking HZ2's True pictures: the near ground was not drawn on Venus, Titan or Earth. "The number of sampled textures (17) in the Fragment stage exceeds the maximum per-stage limit (16)."

**Cause.** The baked ground's shader sat at 15 textures. FE3 (the landing clouds) added one and HZ2 (the air under the clouds) another. WebGPU allows 16 a stage; WebGL2 on the online machines allows more, so every online check drew the ground and passed.

**Fix.** The three small air tables every lit surface reads (sunlight through the air, the sky's light on level ground, the air under a cloud deck) are one 64 by 42 picture (`air-tables.ts`). The ground reads 15 again. In WebGL2 the stand-in ground's picture is the same as before to 1 of 255, under a clear, a part cloudy and a closed sky.

**Check.** `tests/ui/texture-room/check.mjs`, run online as the last part of `ladder-gpu.e2e.mjs` (no new step in `ci.yml`): headless Chromium's software WebGPU keeps the 16 limit, so True's stand-in scenes (`stage/warm-scenes.ts`) are built there and their textures counted. Without the fix it fails on all three ground tiers with the PC's own error. It takes about 15 seconds and fails, not skips, where WebGPU is missing.

**Adding a texture to the ground.** There is room for one more. Put a small table into `air-tables.ts`, or join it to a texture of its own kind, before adding a new one.

**Not covered.** The check builds the stand-in scenes only: a feature they leave out (plants, a base, a cave's own material beyond the standing rock) is not counted. Software WebGPU's canvas reads back black, so the picture itself is still checked on the PC.
