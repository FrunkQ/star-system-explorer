// SB5: comets in True from the kernel's own light (comet.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COMET_NIT, cometCloud, cometDrawn, cometNote, cometReach_m, hasLight, type CometLight } from "../src/comet.ts";

// A five-kilometre comet at its closest to its star, as the kernel answers (the small-bodies contract case).
const comet = (() => {
  const file = new URL("../../../tests/golden/areas/small-bodies.jsonl", import.meta.url);
  const line = readFileSync(file, "utf8").split("\n").find((l) => l.includes('"comet_lit"'))!;
  return (JSON.parse(line) as { comet: CometLight }).comet;
})();
const stand = { key: "k", lux: 1e5, star_rgb: [1, 1, 1] as const, place: (p: [number, number, number]) => p, per_nit: 0 };
const y = (rgb: Float32Array, i: number) => 0.2126 * rgb[3 * i]! + 0.7152 * rgb[3 * i + 1]! + 0.0722 * rgb[3 * i + 2]!;

test("every cloud keeps the light the kernel gives it, whatever the drawing's scale", () => {
  assert.ok(hasLight(comet));
  for (const k of [1, 1e-9]) {
    const d = cometDrawn(comet, { ...stand, place: (p) => [p[0] * k, p[1] * k, p[2] * k] });
    comet.puffs.forEach((p, i) => {
      if (p.of !== "dust") return;
      // Whole light = luminance at the middle × 8π²σ² (gpu-light-cloud.ts), in metres.
      const sigma_m = d.sigma[i]! / k;
      const lumens = y(d.rgb, i) * 8 * Math.PI ** 2 * sigma_m ** 2;
      const want = 4 * Math.PI * p.light * 1e5;
      assert.ok(Math.abs(lumens / want - 1) < 1e-3, `${p.of} ${i}: ${lumens} lm, the kernel gives ${want}`);
    });
  }
});

test("a round cloud of gas stays round and a stretched one keeps its shape to scale", () => {
  const d = cometDrawn(comet, stand);
  comet.puffs.forEach((p, i) => p.spread_m2.forEach((s, c) => assert.ok(Math.abs(d.shape[6 * i + c]! - s) <= 1e-3 * Math.max(...p.spread_m2.slice(0, 3)), `${i} ${c}`)));
});

test("the gas tail lies straight away from the star and what glows has its own colour", () => {
  const r = comet.r_m;
  const far = comet.puffs.filter((p) => p.of === "h2o+").sort((a, b) => Math.hypot(...b.at_m) - Math.hypot(...a.at_m))[0]!;
  const cos = (far.at_m[0] * r[0] + far.at_m[1] * r[1] + far.at_m[2] * r[2]) / Math.hypot(...far.at_m) / Math.hypot(...r);
  assert.ok(cos > 0.97, `${cos}`);
  const d = cometDrawn(comet, stand);
  const c2 = comet.puffs.findIndex((p) => p.of === "c2");
  assert.ok(d.rgb[3 * c2 + 1]! > d.rgb[3 * c2]! && d.rgb[3 * c2 + 1]! > d.rgb[3 * c2 + 2]!, "a coma's carbon glows green");
  // Halley's gas tail: 3.5 watts of carbon monoxide's violet to each of water's red. The eye's luminance is nearly all
  // the red's, yet the light is violet.
  const ions = comet.puffs.filter((p) => p.of === "h2o+").slice(0, 1).flatMap((p) => [p, { ...p, of: "co+", light: 3.5 * p.light }]);
  const two = cometDrawn({ ...comet, glow_nm: { "h2o+": [[615, 1]], "co+": [[426, 0.6], [470, 0.4]] }, puffs: ions }, stand);
  const [red, green, blue] = [0, 1, 2].map((k) => two.rgb[k]! + two.rgb[3 + k]!) as [number, number, number];
  assert.ok(blue > red && red > green, `${[red, green, blue]}`);
});

test("one exposure for every comet, and its reach is where it is still seen", () => {
  const faint = { ...comet, puffs: comet.puffs.map((p) => ({ ...p, light: p.light / 1000 })) };
  assert.equal(cometDrawn(comet, stand).scale, 1 / COMET_NIT);
  assert.equal(cometDrawn(faint, stand).scale, 1 / COMET_NIT, "a faint comet is not lifted to look like a great one");
  assert.ok(cometReach_m(faint, 1e5) < cometReach_m(comet, 1e5));
  const c = cometCloud(cometDrawn(comet, stand), [2, 4, 6], 2, 1e-6);
  assert.deepEqual([c.origin, c.size], [[-1, -2, -3], 2]);
});

test("its words say what it gives off", () => {
  assert.match(cometNote("Halley", comet, 1e5), /^Halley is awake: its water ice turns to gas at .* a second and carries off .* of dust\./);
  assert.equal(cometNote("Halley", { ...comet, puffs: [] }, 1e5), "");
});
