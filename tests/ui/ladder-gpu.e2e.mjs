// The detail ladder's GPU node (VP6) and the texture ladder's bake (VP3) match their processor twins, on WebGL2 always and on WebGPU where the browser
// has it. Builds tests/ui/ladder-gpu/ with Vite into a temporary folder, serves it, draws every noise kind into a
// float target and compares each pixel with ladderAt. Usage: node tests/ui/ladder-gpu.e2e.mjs
import "./chart-first.mjs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { build } from "vite";
import { chromium, serve } from "./harness.mjs";
/** The longest the shader that lays the tiles may be, characters: 35,000 with the edge noise one function, 98,000 written out for each kind. */
const LAY_LONGEST = 45000;
/** The longest shader of a world's first bake, laying its tiles included: 87,000 with the reading written out for every face and place. */
const BAKE_LONGEST = 45000;

const dir = mkdtempSync(join(tmpdir(), "ladder-gpu-"));
await build({ root: "tests/ui/ladder-gpu", base: "./", logLevel: "warn", build: { outDir: dir, emptyOutDir: true, chunkSizeWarningLimit: 4000 } });
const server = await serve(dir);
const port = server.port;
let failed = false;
try {
  for (const [q, label, args, required] of [
    ["?gl", "WebGL2", [], true],
    ["", "WebGPU", ["--enable-unsafe-webgpu"], false],
  ]) {
    const browser = await chromium.launch({ args });
    const page = await browser.newPage();
    await page.goto(`http://localhost:${port}/index.html${q}`);
    await page.waitForFunction(() => window.__done, null, { timeout: 90000 });
    const out = await page.evaluate(() => window.__done);
    await browser.close();
    if (out.error || (label === "WebGPU" && out.backend !== "webgpu")) {
      if (required) throw new Error(`${label}: ${out.error ?? out.backend}`);
      console.log(`${label}: not available here (${out.error ? out.error.split("\n")[0] : out.backend}), skipped`);
      continue;
    }
    assert.ok(out.rungs >= 3, `${label}: only ${out.rungs} rungs`);
    for (const [kind, { maxErr, maxVal }] of Object.entries(out.results)) {
      // float32 on the GPU against f64: within a tenth of a per cent of the largest value.
      const ok = maxErr <= 1e-3 * Math.max(1, maxVal);
      console.log(`${ok ? "ok" : "FAIL"} ${label} ${kind}: largest difference ${maxErr.toExponential(2)} of ${maxVal.toFixed(3)}`);
      if (!ok) failed = true;
    }
    // The processor's answer is rounded to a whole level.
    const ringOk = out.ring.levels <= 0.6 && out.ring.brightest > 100;
    console.log(`${ringOk ? "ok" : "FAIL"} ${label} ring light: within ${out.ring.levels.toFixed(2)} levels of 255 (brightest ${out.ring.brightest})`);
    if (!ringOk) failed = true;
    const v = out.veil;
    const veilOk = v.clear === 0 && Math.abs(v.half - v.want) <= 0.01 * v.want;
    console.log(`${veilOk ? "ok" : "FAIL"} ${label} haze layer: clear sky gives ${v.clear.toFixed(4)}, half-white haze ${v.half.toFixed(4)} (its own share ${v.want.toFixed(4)})`);
    if (!veilOk) failed = true;
    // VP3: the baked cubes against the processor twin. Colour is linear 0..1; the normal's error is a length.
    const { colourErr, normalErr, tiltMax, lit, dark } = out.bake;
    const bakeOk = colourErr <= 0.03 && normalErr <= 0.02 && tiltMax > 0.003 && lit > 0 && dark === 0;
    console.log(`${bakeOk ? "ok" : "FAIL"} ${label} texture bake: colour within ${colourErr.toFixed(4)}, normal within ${normalErr.toFixed(4)} (largest true tilt ${(tiltMax * 180 / Math.PI).toFixed(2)}°); lit globe ${lit} pixels lit, ${dark} black or not a number`);
    if (!bakeOk) failed = true;
    if (label.startsWith("WebGL2")) {
      const short = out.bake.longest > 0 && out.bake.longest <= BAKE_LONGEST;
      console.log(`${short ? "ok" : "FAIL"} ${label} texture bake: the longest shader is ${out.bake.longest} characters (limit ${BAKE_LONGEST})`);
      if (!short) failed = true;
    }
    // DL12: the tiles laid into the atlas, against the processor's.
    const l = out.lay;
    const layOk = l.edges <= l.texels * 1e-3 && l.wet === 0 && l.height_m <= l.span_m * 1e-6;
    console.log(`${layOk ? "ok" : "FAIL"} ${label} tiles laid: ${l.texels} texels, ${l.edges} on the other side of a rough edge, ${l.off} off by one level, ${l.wet} wrongly wet or dry, height within ${(l.height_m * 1000).toFixed(1)} mm of ${(l.span_m / 1000).toFixed(0)} km`);
    if (!layOk) failed = true;
    if (label.startsWith("WebGL2")) {
      const short = l.longest > 0 && l.longest <= LAY_LONGEST;
      console.log(`${short ? "ok" : "FAIL"} ${label} tiles laid: the longest shader is ${l.longest} characters (limit ${LAY_LONGEST})`);
      if (!short) failed = true;
    }
    // Finer ground laid on one face: the same two cubes, holding what a bake from nothing holds.
    const q2 = out.part;
    const partOk = q2.kept && q2.partErr <= 0.002 && q2.moved > 0.05 && JSON.stringify(q2.drawn) === JSON.stringify({ whole: [0], rims: [2, 3, 4, 5] });
    console.log(`${partOk ? "ok" : "FAIL"} ${label} finer ground on one face: ${q2.kept ? "the same cubes" : "new cubes made"}, within ${q2.partErr.toFixed(4)} of a bake from nothing (the ground moved the picture by up to ${q2.moved.toFixed(2)})`);
    if (!partOk) failed = true;
    const k2 = out.kept;
    const keptOk = k2.remade === 0 && k2.both && k2.after;
    console.log(`${keptOk ? "ok" : "FAIL"} ${label} two worlds over the budget: ${k2.remade} made again while both are drawn; the one no longer drawn is ${k2.after ? "let go" : "kept"}`);
    if (!keptOk) failed = true;
    // DN1: a stack level read at texel centres. Colour 0..1 sRGB bytes; the normal is stored as half floats.
    const p = out.patch;
    const patchOk = p.texels > 2000 && p.colourErr <= 0.004 && p.weightErr <= 0.004 && p.normalErr <= 0.004 && p.tiltMax > 0.01;
    console.log(`${patchOk ? "ok" : "FAIL"} ${label} stack level: ${p.texels} texels, colour within ${p.colourErr.toFixed(4)}, weight within ${p.weightErr.toFixed(4)}, normal within ${p.normalErr.toFixed(4)} (largest true tilt ${(p.tiltMax * 180 / Math.PI).toFixed(2)}°)`);
    if (!patchOk) failed = true;
    const rimOk = p.rim.between > 100 && p.rim.colourErr <= 0.01;
    console.log(`${rimOk ? "ok" : "FAIL"} ${label} where the ground read ends: ${p.rim.between} pixels part way, colour within ${p.rim.colourErr.toFixed(4)} of the ground's`);
    if (!rimOk) failed = true;
  }
} finally {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log("ladder GPU check passed");
// The other thing asked of True's shaders on a graphics device: that each stage reads no more textures than a card allows.
await import("./texture-room/check.mjs");
// And that the air inside a giant is the same picture on the card as on the processor.
await import("./inside-air/check.mjs");
