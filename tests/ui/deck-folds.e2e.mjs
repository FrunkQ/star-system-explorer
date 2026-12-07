// RC3: a rocky world's decks carried round its storms on the GPU land where the processor carries them
// (tests/ui/deck-folds/main.ts), on WebGL2 always and on WebGPU where the browser has it. Builds the page with Vite
// into a temporary folder, serves it, and compares each sampled pixel's cloud with the band the processor's fold says
// it came from. Absolute bounds: none of the still picture's pixels and at most 1% of the carried picture's may
// disagree, and the low must have moved at least a tenth of them (so a fold left out shows).
// Usage: node tests/ui/deck-folds.e2e.mjs [--screens <dir>]
import "./chart-first.mjs";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { build } from "vite";

const { chromium } = createRequire(import.meta.url)("playwright");
const screens = process.argv.includes("--screens") ? process.argv[process.argv.indexOf("--screens") + 1] : null;
const dir = mkdtempSync(join(tmpdir(), "deck-folds-"));
await build({ root: "tests/ui/deck-folds", base: "./", logLevel: "warn", build: { outDir: dir, emptyOutDir: true, chunkSizeWarningLimit: 8000 } });
const port = 9600 + Math.floor(Math.random() * 90);
const server = spawn(process.execPath, ["scripts/serve.mjs", dir, String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));
let failed = false;
try {
  for (const [q, label, args, required] of [
    [`?gl${screens ? "&show" : ""}`, "WebGL2", [], true],
    [`?x${screens ? "&show" : ""}`, "WebGPU", ["--enable-unsafe-webgpu"], false],
  ]) {
    const browser = await chromium.launch({ args });
    const page = await browser.newPage();
    if (process.env.SSE_DEBUG) page.on("console", (m) => console.log(`  [${label}] ${m.text().slice(0, 600)}`));
    await page.goto(`http://localhost:${port}/index.html${q}`);
    let out;
    try {
      await page.waitForFunction(() => window.__done, null, { timeout: 300000 });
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
    if (screens && out.show) {
      mkdirSync(screens, { recursive: true });
      out.show.forEach((u, i) => writeFileSync(join(screens, `deck-folds-${label}-${i ? "half-day" : "still"}.png`), Buffer.from(u.split(",")[1], "base64")));
    }
    const ok = out.still === 0 && out.wrong <= 0.01 * out.checked && out.moved >= 0.1 * out.checked;
    console.log(`${ok ? "ok" : "FAIL"} ${label}: ${out.checked} pixels, still picture ${out.still} wrong, carried half a day ${out.wrong} wrong, ${out.moved} moved into another band`);
    if (!ok) failed = true;
  }
} finally {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log("deck folds GPU check passed");
