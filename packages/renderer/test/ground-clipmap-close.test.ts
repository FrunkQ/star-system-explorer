// UR7e: the levels that only an eye close to the ground sees.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CLIPMAP_TIERS, closeLevels, finestFor, levelCount, type GroundClipmap } from "../src/ground-clipmap.ts";

test("ground finer than a tier's own is drawn only from close to it, down to cells of about a millimetre", () => {
  for (const spacing_m of [20, 81, 330])
    for (const { n, finest_m } of Object.values(CLIPMAP_TIERS)) {
      const usual = levelCount(spacing_m, finest_m);
      const close = closeLevels(spacing_m, usual);
      const levels = Array.from({ length: usual + close });
      const spacing = (k: number) => spacing_m / 2 ** k;
      const c = { s: { n, close_levels: close }, levels, spacing } as unknown as GroundClipmap;
      const plain = { s: { n }, levels: levels.slice(0, usual), spacing } as unknown as GroundClipmap;
      for (const up of [1, 1.7, 40, 3000]) assert.equal(finestFor(c, up), finestFor(plain, up), `${up} m up: as without them`);
      const least = spacing(finestFor(c, 0.004));
      assert.ok(least <= 0.0018 && least > 0.0005, `${spacing_m} m apart, tier of ${finest_m} m: ${least} m`);
      // Never a square narrower than the eye is high.
      for (const up of [0.5, 0.2, 0.05]) assert.ok(((n - 1) / 2) * spacing(finestFor(c, up)) >= up);
    }
});
