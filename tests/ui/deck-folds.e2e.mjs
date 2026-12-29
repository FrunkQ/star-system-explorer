// RC3: a rocky world's decks carried round its storms on the GPU land where the processor carries them
// (tests/ui/deck-folds/main.ts), on WebGL2 always and on WebGPU where the browser has it. Builds the page with Vite
// into a temporary folder, serves it, and compares each sampled pixel's cloud with the band the processor's fold says
// it came from. Absolute bounds: none of the still picture's pixels and at most 1% of the carried picture's may
// disagree, and the low must have moved at least a tenth of them (so a fold left out shows).
// Then the same decks at disc size against a drawing eight times finer, averaged down (deck-folds/detail.ts): clouds
// are never drawn finer than a pixel and keep the kernel's cover (render-mining item 2).
// Usage: node tests/ui/deck-folds.e2e.mjs [--screens <dir>]
import "./chart-first.mjs";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { chromium, serve } from "./harness.mjs";

const screens = process.argv.includes("--screens") ? process.argv[process.argv.indexOf("--screens") + 1] : null;
const dir = mkdtempSync(join(tmpdir(), "deck-folds-"));
await build({ root: "tests/ui/deck-folds", base: "./", logLevel: "warn", build: { outDir: dir, emptyOutDir: true, chunkSizeWarningLimit: 8000 } });
const server = await serve(dir);
const port = server.port;
let failed = false;
try {
  for (const [q, label, args, required] of [
    [`?gl${screens ? "&show" : ""}`, "WebGL2", [], true],
    [`?x${screens ? "&show" : ""}`, "WebGPU", ["--enable-unsafe-webgpu"], false],
  ]) {
    const browser = await chromium.launch({ args });
    const page = await browser.newPage();
    if (process.env.SSE_DEBUG) page.on("console", (m) => console.log(`  [${label}] ${m.text().slice(0, 600)}`));
    await page.addInitScript(() => {
      window.__longest = 0;
      const note = (t) => (window.__longest = Math.max(window.__longest, t.length));
      const gl = WebGL2RenderingContext.prototype.shaderSource;
      WebGL2RenderingContext.prototype.shaderSource = function (s, t) {
        note(t);
        return gl.call(this, s, t);
      };
      if (!globalThis.GPUDevice) return;
      const make = GPUDevice.prototype.createShaderModule;
      GPUDevice.prototype.createShaderModule = function (d) {
        note(d.code);
        return make.call(this, d);
      };
    });
    await page.goto(`http://localhost:${port}/index.html${q}`);
    let out;
    try {
      await page.waitForFunction(() => window.__done, null, { timeout: 300000 });
      out = await page.evaluate(() => ({ ...window.__done, longest: window.__longest }));
    } catch (e) {
      out = { error: `the page crashed: ${String(e).split("\n")[0]}` };
    }
    await browser.close().catch(() => {});
    if (out.error || (label === "WebGPU" && out.backend !== "webgpu")) {
      if (required) throw new Error(`${label}: ${out.error ?? out.backend}`);
      console.log(`${label}: not available here (${out.error ? out.error.split("\n")[0] : out.backend}), skipped`);
      continue;
    }
    if (screens && out.show) {
      mkdirSync(screens, { recursive: true });
      out.show.forEach((u, i) => writeFileSync(join(screens, `deck-folds-${label}-${i ? "half-day" : "still"}.png`), Buffer.from(u.split(",")[1], "base64")));
      if (out.far?.show) writeFileSync(join(screens, `cloud-far-${label}.png`), Buffer.from(out.far.show.split(",")[1], "base64"));
      (out.light?.show ?? []).forEach((u, i) => writeFileSync(join(screens, `cloud-light-${label}-${["terminator", "terminator-close", "crescent"][i]}.png`), Buffer.from(u.split(",")[1], "base64")));
      (out.detail?.show ?? []).forEach((u, i) => writeFileSync(join(screens, `cloud-detail-${label}-${i ? "eight-times-averaged" : "disc-size"}.png`), Buffer.from(u.split(",")[1], "base64")));
    }
    // The clouds are drawn by one program of a size Direct3D can build in seconds: 330,000 characters here (722,000 with
    // three decks) took it over a minute, and a still globe waits for it before it sharpens (29 Dec 2026).
    const sok = out.longest > 0 && out.longest <= 150000;
    console.log(`${sok ? "ok" : "FAIL"} ${label} longest program: ${out.longest} characters`);
    if (!sok) failed = true;
    const d = out.detail;
    // Clouds never finer than a pixel (detail.ts): absolute bounds. With every octave point-sampled (before the fix)
    // the disc-size drawing was a grey veil with salt in it: rms 0.136, correlation with the truth well under these.
    const dok = d.corr >= 0.9 && d.contrast >= 0.8 && d.rms <= 0.13 && Math.abs(d.bias) <= 0.03;
    console.log(`${dok ? "ok" : "FAIL"} ${label} detail at disc size: correlation ${d.corr.toFixed(3)}, contrast ${d.contrast.toFixed(3)}, rms ${d.rms.toFixed(3)}, bias ${d.bias.toFixed(3)}, cover ${d.cover.toFixed(3)} over ${d.pixels} pixels`);
    if (!dok) failed = true;
    // Cloud tops' own light (detail.ts lightCheck): lit just past the ground's terminator, dark beyond the tops' dip.
    // Before the tops had their own light, the night side was exactly black past the ground's terminator (0.0000).
    const li = out.light;
    // With no radius given (the clock stopped), the tops must not be taken as thousands of radii high: on the PC's GPU
    // that lit the whole night side white (RM1 first cut).
    const lok = li.pastTerminator >= 0.001 && li.deepNight <= 0.0005 && li.deepNightNoRadius <= 0.0005;
    console.log(`${lok ? "ok" : "FAIL"} ${label} cloud tops past the terminator: ${li.pastTerminator.toFixed(4)} lit within the dip, ${li.deepNight.toFixed(4)} beyond it, ${li.deepNightNoRadius.toFixed(4)} with no radius given`);
    if (!lok) failed = true;
    // FE3e: with the star 9° to 17° up, no cloud top stands so steep that it is black (the engraved strokes of 29 Dec).
    const topsOk = li.dayPixels > 500 && li.darkByDay >= 0.5;
    console.log(`${topsOk ? "ok" : "FAIL"} ${label} cloud tops by day: the darkest one in a hundred keeps ${li.darkByDay.toFixed(2)} of the middle one's light, over ${li.dayPixels} pixels`);
    if (!topsOk) failed = true;
    // OB1 (detail.ts airCheck): a deck seen from above keeps what the air over its own top lets through, to 1 in 100.
    // Drawn under the whole air, a top at 8 km kept 0.67 of its blue where it should keep 0.86.
    const aok = ["ground", "high"].every((k) => out.air[k].every((x, i) => Math.abs(x - out.air[`${k}Want`][i]) <= 0.01));
    const three = (v) => v.map((x) => x.toFixed(3)).join(" ");
    console.log(`${aok ? "ok" : "FAIL"} ${label} cloud through the air above it: at the ground ${three(out.air.ground)} (worked out ${three(out.air.groundWant)}), at 8 km ${three(out.air.high)} (worked out ${three(out.air.highWant)})`);
    if (!aok) failed = true;
    // OB1 (detail.ts blockCheck): the light on the tops is smooth, not in blocks of two by two pixels.
    const bok = out.blocks.inside > 0 && out.blocks.inside >= 0.9 * out.blocks.across;
    console.log(`${bok ? "ok" : "FAIL"} ${label} light on the tops: steps of ${out.blocks.inside.toFixed(5)} inside a block of two by two, ${out.blocks.across.toFixed(5)} between blocks`);
    if (!bok) failed = true;
    // A far world through a long lens (detail.ts farCheck): the deck never loses to its own ground in the depth buffer.
    const fok = out.far.holes <= 0.005;
    console.log(`${fok ? "ok" : "FAIL"} ${label} far world through a long lens: ${(100 * out.far.holes).toFixed(2)}% of the disc shows holes in full cloud`);
    if (!fok) failed = true;
    const ok = out.still === 0 && out.wrong <= 0.01 * out.checked && out.moved >= 0.1 * out.checked;
    console.log(`${ok ? "ok" : "FAIL"} ${label}: ${out.checked} pixels, still picture ${out.still} wrong, carried half a day ${out.wrong} wrong, ${out.moved} moved into another band`);
    if (!ok) failed = true;
  }
  // A globe sharpens with its clouds' program still in the building, and takes them in when it is built (rest.ts).
  {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    if (process.env.SSE_DEBUG) page.on("console", (m) => console.log(`  [rest] ${m.text().slice(0, 600)}`));
    await page.addInitScript(() => {
      if (globalThis.navigator) Object.defineProperty(navigator, "gpu", { value: undefined });
      const P = WebGL2RenderingContext.prototype;
      const [par, src, att] = [P.getParameter, P.shaderSource, P.attachShader];
      const cloudy = new WeakSet();
      const ours = new WeakSet();
      let open = false;
      window.__held = 0;
      window.__let = () => (open = true);
      P.getParameter = function (k) {
        return k === 0x9246 ? "NVIDIA GeForce RTX 4070" : par.call(this, k);
      };
      // The clouds' program is known by what it works out, not by its length: the glare's blur has grown past half of it.
      P.shaderSource = function (s, t) {
        if (/\bcloudTau\b/.test(t)) cloudy.add(s);
        return src.call(this, s, t);
      };
      P.attachShader = function (p, s) {
        if (cloudy.has(s)) ours.add(p);
        return att.call(this, p, s);
      };
      // Where the browser has no such extension, every other program is said to be ready when asked.
      const ext = P.getExtension;
      P.getExtension = function (n) {
        return ext.call(this, n) ?? (n === "KHR_parallel_shader_compile" ? { COMPLETION_STATUS_KHR: 0x91b1 } : null);
      };
      const ask = P.getProgramParameter;
      P.getProgramParameter = function (p, k) {
        if (k !== 0x91b1) return ask.call(this, p, k);
        if (open || !ours.has(p)) return true;
        window.__held++;
        return false;
      };
    });
    await page.goto(`http://localhost:${port}/index.html?rest`);
    await page.waitForFunction(() => window.__rest, null, { timeout: 150000 });
    const r = await page.evaluate(() => window.__rest);
    await browser.close().catch(() => {});
    const ok = !r.error && !r.settledEarly && r.with[0] > r.without[0] + 40;
    console.log(`${ok ? "ok" : "FAIL"} a globe sharpens before its clouds are built: ${r.error ?? `red ${r.without[0]} without them, ${r.with[0]} with them, ${r.settledEarly ? "called sharp too early" : "sharp only with them"}`}`);
    if (!ok) failed = true;
  }
} finally {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log("deck folds GPU check passed");
