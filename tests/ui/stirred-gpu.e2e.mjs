// The stirred face's GPU carrying (WS5, stirred-gpu.ts) matches its processor twin (stirred-carry.ts) on the kernel's
// own table, on WebGL2 always and on WebGPU where the browser has it. Builds tests/ui/stirred-gpu/ with Vite into a
// temporary folder, serves it, carries a 64-cell patch on Neptune both ways and compares where each cell is read.
// Usage: node tests/ui/stirred-gpu.e2e.mjs (SSE_ONLY=banded runs only the checks with that in their address)
import "./chart-first.mjs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { chromium, serve } from "./harness.mjs";
import { trueOnly } from "./true.mjs";

trueOnly();

const dir = mkdtempSync(join(tmpdir(), "stirred-gpu-"));
await build({ root: "tests/ui/stirred-gpu", base: "./", logLevel: "warn", build: { outDir: dir, emptyOutDir: true, chunkSizeWarningLimit: 8000 } });
const server = await serve(dir);
const port = server.port;
// Float32 against float64 over a thousand steps. Where the cloud was carried from agrees to a kilometre or so; where
// it is read is that place drifted along its row for its age, so a carried latitude off by 0.001° (a float's worth over
// a thousand steps) moves the read by the jet's shear times the age: tens of kilometres at three weeks, the processor's
// own float64 just as sensitive to its own last digits, and the GPU's to how its compiler folds the sums (the same
// shader with the table's numbers as uniforms moved one cell from 36 to 41 km, JB4). Every read is held to the design's
// JB4 check, within a pixel of the 1024-wide face (SSE4-jet-barriers-design.md section 8; Neptune's pixel is 152 km),
// and the first read, a few days old, to a tenth of one. Measured 1 Dec: worst 2.1 km and 61 km on SwiftShader, 45 km
// on AC-ProArt's RTX 4070. A broken carrying misses by hundreds.
// Near a storm the flow is chaotic: the processor's own float64 path moves a read by hundreds of kilometres when its
// start moves by metres, so the float's grain does the same to the GPU's. The still reads such cloud from a face level
// as coarse as the map's stretch there (stirred-still.ts), a footprint of about the stretch times a pixel, and a place
// inside half of it reads the same mean. So a read stretched more than the checks above allow is held to half its
// footprint instead, the stretch measured on the processor's path (as stirred-carry.test.ts holds the kernel's).
// Alex chose this on 12 Dec 2026: "we accept random at this stage - determinism gets us so far but we are in literal
// butterfly effect territory" (and 10 Dec: "Chaos is the nature of this beast. relax a lot.").
const NEPTUNE_KM = 24764;
const PIXEL_KM = (2 * Math.PI * NEPTUNE_KM) / 1024;
const YOUNG_KM = PIXEL_KM / 10;
/** The longest the carrying's shader may be, characters: 44,700 when each sum was written once (GS1), 182,000 before. */
const LONGEST = 60000;
/** How far the wind round a storm may be from the processor's, m/s: 0.055 on an RTX 4070 (GS1), 592 with the smooth curve's cube lost (gpu-curves.ts). */
const WIND = 0.15;
let failed = false;
try {
  const extra = process.env.SSE_PROBE ? `&${process.env.SSE_PROBE}` : "";
  const only = process.env.SSE_ONLY;
  for (const [q, label, args, required] of [
    [`?gl${extra}`, "WebGL2", [], true],
    // JB3's tables: one path to the stir horizon, read at three ages.
    [`?gl&horizon${extra}`, "WebGL2, read to the horizon", [], true],
    ["?gl&wind", "WebGL2, the wind round the storms", [], true],
    ["?gl&banded", "WebGL2, the band a place falls in", [], true],
    ["", "WebGPU", ["--enable-unsafe-webgpu"], false],
    ["?wind", "WebGPU, the wind round the storms", ["--enable-unsafe-webgpu"], false],
    ["?banded", "WebGPU, the band a place falls in", ["--enable-unsafe-webgpu"], false],
  ]) {
    if (only && !q.includes(only)) continue;
    const browser = await chromium.launch({ args });
    const page = await browser.newPage();
    if (process.env.SSE_DEBUG) page.on("console", (m) => console.log(`  [${label}] ${m.text().slice(0, Number(process.env.SSE_DEBUG_LEN ?? 600))}`));
    await page.goto(`http://localhost:${port}/index.html${q}`);
    let out;
    try {
      await page.waitForFunction(() => window.__done, null, { timeout: 900000 });
      out = await page.evaluate(() => window.__done);
    } catch (e) {
      // A software device can run out of memory building the shader (SwiftShader's WebGPU does, in a 16 GB container).
      out = { error: `the page crashed: ${String(e).split("\n")[0]}` };
    }
    await browser.close().catch(() => {});
    if (out.error || (label.startsWith("WebGPU") && out.backend !== "webgpu")) {
      if (required) throw new Error(`${label}: ${out.error ?? out.backend}`);
      console.log(`${label}: not available here (${out.error ? out.error.split("\n")[0] : out.backend}), skipped`);
      continue;
    }
    if (q.includes("banded")) {
      // Ages in days, in float32.
      const wrong = out.cells.filter((c) => !(c.km[0] < 0.01));
      for (const c of wrong.slice(0, 5)) console.log(`  latitude ${c.cpu[0].toFixed(2)}: GPU reads ages ${c.gpu}, the processor ${c.cpu.slice(1)}`);
      console.log(`${wrong.length ? "FAIL" : "ok"} ${label}: ${out.cells.length} latitudes, ${wrong.length} read at another band's age`);
      if (wrong.length || !out.cells.length) failed = true;
      continue;
    }
    if (q.includes("wind")) {
      const right = out.cells.length > 0 && out.wind <= WIND;
      console.log(`${right ? "ok" : "FAIL"} ${label}: ${out.cells.length} places, at worst ${out.wind.toFixed(3)} m/s from the processor's (limit ${WIND})`);
      if (!right) failed = true;
      continue;
    }
    const worst = Math.max(...out.cells.flatMap((c) => c.km));
    const limit = PIXEL_KM;
    const bound = (c, r) => Math.max(r === 0 ? YOUNG_KM : limit, (PIXEL_KM / 2) * c.stretch[r]);
    const bad = out.cells.filter((c) => !c.km.every((x, r) => x <= bound(c, r)));
    const young = Math.max(...out.cells.map((c) => c.km[0]));
    const stretched = out.cells.filter((c) => c.km.some((x, r) => x > (r === 0 ? YOUNG_KM : limit))).length;
    for (const c of bad.slice(0, 5)) console.log(`  cell ${c.k}: GPU ${c.gpu.map((x) => x.toFixed(3))} against ${c.cpu.map((x) => x.toFixed(3))} (${c.km.map((x) => x.toFixed(2))} km, bounds ${c.km.map((_, r) => bound(c, r).toFixed(0))} km)`);
    if (stretched) console.log(`  ${stretched} cells past the plain bounds, held to half their read's footprint`);
    const ok = bad.length === 0;
    console.log(`${ok ? "ok" : "FAIL"} ${label}: ${out.cells.length} cells carried, worst ${young.toFixed(2)} km (first read, limit ${YOUNG_KM.toFixed(1)}) and ${worst.toFixed(2)} km (all reads, limit ${limit.toFixed(1)}) from the processor's, in ${(out.ms / 1000).toFixed(1)} s`);
    if (!ok) failed = true;
    if (label.startsWith("WebGL2")) {
      const short = out.longest > 0 && out.longest <= LONGEST;
      console.log(`${short ? "ok" : "FAIL"} ${label}: the longest shader is ${out.longest} characters (limit ${LONGEST})`);
      if (!short) failed = true;
    }
    const pic = out.picture;
    // Places in float32 and levels in whole numbers, against float64 throughout.
    const same = pic.most <= 2;
    console.log(`${same ? "ok" : "FAIL"} ${label}: the still within ${pic.most} levels of the processor's, ${(100 * pic.off).toFixed(2)}% of its numbers off (${pic.ms.toFixed(0)} ms, the processor ${pic.cpuMs.toFixed(0)} ms)`);
    if (!same) failed = true;
  }
} finally {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log("stirred GPU check passed");
