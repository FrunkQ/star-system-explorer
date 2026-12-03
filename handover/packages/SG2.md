# SG2: a hint of a glow on the star, pulsing with its flares

Owner thread "Build the shared starfield backdrop", 2 Dec 2026, at Alex's word ("the star glow is a little OTT"; "it
washed everything out - including your backdrop - cut it a lot... a hint of a glow on the star is enough - animated
even better"; "flaring frequency - distant view of the stars flaring and CME event frequency"; "do it").

## What changed (renderer `star-glow.ts`, `star-now.ts`)

- `HALO_STRENGTH` = 1/10: the halo draws a tenth of the CIE glare equation. True's exposure is not metered (VP4), so
  the full glare drowned the star's neighbourhood and the sky behind it.
- `GLOW_REACH_DEG` 20 → 10: the halo picture, and the finish's glare ladder, stop at 10°.
- `flareGlow(boost)`: the halo brightens with the kernel's own flares (`flareBoost`, each flare's white light over
  the star's light), by `FLARE_GLOW_GAIN` = 2000 times that share, at most `FLARE_GLOW_MAX` = 3 times over. When a
  flare comes and how strong against others are the kernel's; only the size of the pulse is lifted. The kernel's
  ejections were already drawn in the halo, and stay so.
- The view's note reads the drawn strength ("outshines a sunlit surface out to about 2.0°", was 4.8°).
- Fudge rows SG1 and VP1 updated.

## Checks

- `star-now.test.ts`: the halo is faint at its edge; a flare test (quiet star unchanged, bigger flare brighter,
  capped).
- `star-gpu-check.test.ts`: the risen rope's ratio test now passes at 122 (was 186 over the full glare; a dimmer glow
  clips the standing rope less). Threshold 150 → 100, with the reason in the test.
- Browser (headless WebGL2, Sol, True, Long): shots in project files `sse4/handover-screens/SG2-screens/`.
