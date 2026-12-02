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
  assert.match(src("gpu-globe.ts"), /num\(atm\?\.sun, STAR_LIGHT\)/);
  assert.match(src("gpu.ts"), /new PointLight\(0xffffff, STAR_LIGHT, 0, 0\), sun: new DirectionalLight\(0xffffff, STAR_LIGHT\)/);
  assert.match(src("gpu.ts"), /sh\.set\(it\.rel, it\.radius, toStar, STAR_LIGHT\)/);
});

test("one tone map for the Body globe and the system view when switched on: PBR Neutral; classic stays the default until Alex has seen it", () => {
  assert.equal(TONE_DEFAULT, "classic");
  assert.equal(toneChoice(), "classic", "no address or storage entry: the default");
  for (const f of ["finish.ts", "gpu-globe.ts"]) assert.match(src(f), /NeutralToneMapping/, f);
  assert.match(src("finish.ts"), /toneChoice\(\) === "neutral" \? NeutralToneMapping : AgXToneMapping/);
  assert.match(src("gpu-globe.ts"), /tone === "neutral" \? NeutralToneMapping : ACESFilmicToneMapping/);
});
