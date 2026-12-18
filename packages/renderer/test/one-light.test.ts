// PQ18, one light: every True drawing lights a world with the same star (STAR_LIGHT) and turns light into the screen's
// colours by the same tone map, so the Body globe and the system view show a world equally bright and equally coloured.
// The grey card's brightness on the GPU itself is tests/ui/grey-card.e2e.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ATMOSPHERE } from "../src/passes.ts";
import { STAR_LIGHT, TONE_DEFAULT, toneChoice } from "../src/star-light.ts";

const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");

test("the Body globe's star is the system view's star", () => {
  assert.equal(ATMOSPHERE.params.find((p) => p.name === "sun")?.default, STAR_LIGHT);
  // One world layer (world stage step C): the Body globe is a scene for gpu.ts, lit by its star, with no renderer of its own.
  assert.match(src("globe-scene.ts"), /light: \{ from: lamp \}, finish: \{/);
  assert.doesNotMatch(src("runtime.ts") + src("globe-scene.ts") + src("photograph.ts"), /WebGPURenderer|gpu-globe/);
  assert.match(src("gpu.ts"), /new PointLight\(0xffffff, STAR_LIGHT, 0, 0\), sun: new DirectionalLight\(0xffffff, STAR_LIGHT\)/);
  assert.match(src("gpu.ts"), /sh\.set\(it\.rel, it\.radius, toStar, STAR_LIGHT[,)]/);
});

test("one tone map for the Body globe and the system view: PBR Neutral by default (Alex, 2 Dec 2026); classic on request", () => {
  assert.equal(TONE_DEFAULT, "neutral");
  assert.equal(toneChoice(), "neutral", "no address or storage entry: the default");
  assert.match(src("finish.ts"), /toneChoice\(\) === "neutral" \? NeutralToneMapping : AgXToneMapping/);
  // The Body globe's True goes through that same finish: no tone map anywhere else in the renderer.
  for (const f of ["gpu.ts", "runtime.ts", "globe-scene.ts", "photograph.ts"]) assert.doesNotMatch(src(f), /ToneMapping/, f);
});
