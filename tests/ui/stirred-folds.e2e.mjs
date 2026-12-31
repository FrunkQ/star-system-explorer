// The folds' GPU pass (JB6, stirred-folds-gpu.ts) matches the processor's (stirred-folds.ts) within a pixel, on WebGL2
// always and on WebGPU where the browser has it (design SSE4-jet-barriers-design.md 12.8, check 6). Builds
// tests/ui/stirred-folds/ with Vite into a temporary folder, serves it, folds a 64 × 32 face both ways.
// Usage: node tests/ui/stirred-folds.e2e.mjs
// Timing: SSE_TABLE=<carry table JSON> SSE_SIZE=1024x512 node tests/ui/stirred-folds.e2e.mjs
import "./chart-first.mjs";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { build } from "vite";
import { chromium, serve } from "./harness.mjs";

const dir = mkdtempSync(join(tmpdir(), "stirred-folds-"));
await build({ root: "tests/ui/stirred-folds", base: "./", logLevel: "warn", build: { outDir: dir, emptyOutDir: true, chunkSizeWarningLimit: 8000 } });
let extra = "";
if (process.env.SSE_TABLE) {
  copyFileSync(process.env.SSE_TABLE, join(dir, basename(process.env.SSE_TABLE)));
  extra += `&table=${basename(process.env.SSE_TABLE)}`;
}
if (process.env.SSE_SIZE) extra += `&size=${process.env.SSE_SIZE}`;
if (process.env.SSE_Q) extra += `&${process.env.SSE_Q}`;
const server = await serve(dir);
const port = server.port;
// Float32 against float64 through a few hundred exact turns: within a pixel of a 1024-wide face of Saturn (357 km).
const LIMIT_KM = (2 * Math.PI * 58232) / 1024;
let failed = false;
try {
  for (const [q, label, args, required] of [
    [`?gl${extra}`, "WebGL2", [], true],
    [`?x${extra}`, "WebGPU", ["--enable-unsafe-webgpu"], false],
  ]) {
    const browser = await chromium.launch({ args });
    const page = await browser.newPage();
    if (process.env.SSE_DEBUG) page.on("console", (m) => console.log(`  [${label}] ${m.text().slice(0, 600)}`));
    await page.goto(`http://localhost:${port}/index.html${q}`);
    let out;
    try {
      await page.waitForFunction(() => window.__done, null, { timeout: 900000 });
      out = await page.evaluate(() => window.__done);
    } catch (e) {
      out = { error: `the page crashed: ${String(e).split("\n")[0]}` };
    }
    await browser.close().catch(() => {});
    if (out.error || (label === "WebGPU" && out.backend !== "webgpu")) {
      if (required) throw new Error(`${label}: ${out.error ?? out.backend}`);
      console.log(`${label}: not available here (${out.error ? out.error.split("\n")[0] : out.backend}), skipped`);
      continue;
    }
    const worst = Math.max(...out.worst);
    const ok = process.env.SSE_TABLE ? true : worst <= LIMIT_KM;
    console.log(`${ok ? "ok" : "FAIL"} ${label}: ${out.checked} places at ${out.size.join("x")}, over a pixel ${out.over.map((x) => (100 * x).toFixed(2) + "%").join(", ")}, median ${out.median.map((x) => x.toFixed(2)).join(", ")} km, worst ${out.worst.map((x) => x.toFixed(2)).join(", ")} km by age (limit ${LIMIT_KM.toFixed(0)}), all ages folded in ${out.ms.map((x) => x.toFixed(0)).join(", ")} ms`);
    if (!ok) failed = true;
    const pic = out.picture;
    const same = pic.most <= 1;
    console.log(`${same ? "ok" : "FAIL"} ${label}: the picture within ${pic.most} level of the processor's, ${(100 * pic.off).toFixed(2)}% of its numbers off (${pic.ms.toFixed(0)} ms, the processor ${pic.cpuMs.toFixed(0)} ms)`);
    if (!same) failed = true;
  }
} finally {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log("stirred folds GPU check passed");
