// The card draws the air inside a giant as the processor does (UR7c): the kernel's own columns (tests/golden/areas/
// from-here.jsonl), over the cloud, in it and under it, looking up and down, on WebGPU and on WebGL2.
// Usage alone: node tests/ui/inside-air/check.mjs
import "../chart-first.mjs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { chromium, serve } from "../harness.mjs";

const dir = mkdtempSync(join(tmpdir(), "inside-air-"));
await build({ root: "tests/ui/inside-air", base: "./", logLevel: "warn", build: { outDir: dir, emptyOutDir: true, chunkSizeWarningLimit: 8000 } });
const server = await serve(dir);
let failed = false;
try {
  for (const on of ["webgpu", "webgl2"]) {
    const browser = await chromium.launch({ args: on === "webgpu" ? ["--enable-unsafe-webgpu"] : ["--disable-features=WebGPU"] });
    const page = await browser.newPage({ deviceScaleFactor: 2 });
    page.on("console", (m) => m.type() === "error" && console.log(`  ${m.text().slice(0, 400)}`));
    await page.goto(`http://localhost:${server.port}/index.html${process.env.SHOT ? "?see" : ""}`);
    await page.waitForFunction(() => window.__done, null, { timeout: 120000 });
    const out = await page.evaluate(() => window.__done);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${on}.png`, fullPage: true });
    await browser.close();
    if (out.error || out.backend !== on) throw new Error(`${on}: ${out.error ?? `drawn on ${out.backend}`}`);
    for (const r of out.rows) {
      // The same sums in the same order: a point may round the other way, and no more.
      const ok = r.mean < 0.1 && r.off < 0.001 && r.mid > 1;
      if (!ok) failed = true;
      console.log(`${ok ? "ok" : "FAIL"} ${on}, ${r.what}: ${r.mean.toFixed(2)} of 255 apart on the mean, ${(100 * r.off).toFixed(1)}% of points over 6, worst ${r.worst}, mean light ${r.mid.toFixed(0)}`);
    }
    const { first, rest, light, flat, turned, again, rest_px, rested } = out.deep;
    const ok = on === "webgl2" ? first === "flat" && rest === 0 && turned === "flat" && rested === "flat" : /^(late|deep)$/.test(first) && rest >= 8 && light > 10 && turned === "deep, more" && again === 0 && rested === "deep" && rest_px === 320;
    if (!ok) failed = true;
    console.log(`${ok ? "ok" : "FAIL"} ${on}, asked for whole: first ${first}, ${rest} looks at the deep clouds, mean light ${light.toFixed(0)} (first ${flat.toFixed(0)}), turned: ${turned}, shown again ${again} apart; on a stage come to rest: ${rested}, ${rest_px} dots across 160`);
  }
} finally {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log("inside the air: the card draws what the processor does");
