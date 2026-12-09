# Track CLK: the picture's clock

Owner: thread "Run all animation off the clock" (opened 26 Nov 2026). What it is: one source of time for everything
that moves on screen, the campaign's clock (Alex, 26 Nov: "advancing time fast animates a sun, planets whizz round and
asteroids/belts circle at their correct speeds"). CLK is a code only, never shown in the product.

| Package | State | Log |
|---|---|---|
| CLK1 one clock (`ui-contract/src/picture-clock.ts`, `ws.clock`), set by the ruler's play; system 3D and True (star, worlds, belts), size comparison globes (On the clock), Land's sea on it; still when stopped; motions faster than the pictures named | done 26 Nov 2026 | `packages/CLK1.md` |
| CLK2 the Run desk's clock (TM3a) sets the rate too | done 26 Nov 2026, in the CLK1 PR | `packages/CLK1.md` |
| CLK2b the gallery's caption says its own clock in `rateWords` | queued | |
| CLK3 flares read again as the clock leaves the first year; cells on clock seconds alone; a time exposure for fast motion | queued | |
| CLK4 one picture time that can be held and stepped (`ui-contract/src/picture-time.ts`): the stage, `ws.clock`, the ruler's play and every motion loop read it; `ssePictureTime.hold()` / `step(ms)` / `release()` for frame-exact film (built by the world stage thread at the coordinator's request) | done 7 Dec 2026 | `packages/CLK4.md` |
