// True's shaders fit a real graphics card: WebGPU lets one stage of a shader read 16 textures, WebGL2 on a computer
// often 32, so a shader over the limit draws in every online check and leaves a hole on a real card (27 Dec 2026: the
// near ground went missing on every world when two changes each added one). Headless Chromium's software WebGPU keeps
// the same limit, so True's stand-in scenes are built here and their textures counted.
// The same scenes are then held still for a dozen frames, which must leave no more graphics buffers than they found.
// The last part of ladder-gpu.e2e.mjs, so it runs wherever that does. Usage alone: node tests/ui/texture-room/check.mjs [scene,scene]
import "../chart-first.mjs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { chromium, serve } from "../harness.mjs";

/** WebGPU's own default, which three.js asks for: the most sampled textures a stage may read on every device. */
const MOST = 16;
const channel = process.env.SSE_CHANNEL;
const high = process.env.SSE_GPU === "high" ? ["--force_high_performance_gpu"] : [];
const dir = mkdtempSync(join(tmpdir(), "texture-room-"));
await build({ root: "tests/ui/texture-room", base: "./", logLevel: "warn", build: { outDir: dir, emptyOutDir: true, chunkSizeWarningLimit: 8000 } });
const server = await serve(dir);
let failed = false;
try {
  for (const scene of process.argv[2]?.split(",") ?? ["ultra", "high", "basic", "system", "world", "globe", "craft", "launch"]) {
    const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu", ...high], ...(channel ? { channel } : {}) });
    const page = await browser.newPage();
    if (process.env.SSE_DEBUG) page.on("console", (m) => console.log(`  ${m.text()}`));
    await page.goto(`http://localhost:${server.port}/index.html?${scene}`);
    await page.waitForFunction(() => window.__done, null, { timeout: 300000 });
    const out = await page.evaluate(() => window.__done);
    await browser.close().catch(() => {});
    // Not skipped where WebGPU is missing: a check that quietly stops looking is how this got through.
    if (out.error || out.backend !== "webgpu") throw new Error(`${scene}: ${out.error ?? `no WebGPU here (${out.backend})`}`);
    const { shaders, vertex, fragment } = out.row;
    const ok = shaders > 0 && vertex <= MOST && fragment <= MOST && !out.errors.length;
    if (!ok) failed = true;
    console.log(`${ok ? "ok" : "FAIL"} ${scene in { ultra: 1, high: 1, basic: 1 } ? `the ground, ${scene}` : scene}: ${shaders} shaders, at most ${fragment} textures a pixel and ${vertex} a corner (limit ${MOST}, device ${out.limit})`);
    for (const [what, n] of Object.entries(out.grew)) {
      if (n > 0) failed = true;
      console.log(`${n > 0 ? "FAIL" : "ok"} ${scene}, ${what}: ${n} graphics buffers more after 12 further frames`);
    }
    for (const e of out.errors) console.log(`     ${e.split("\n")[0]}`);
  }
} finally {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log("texture count check passed");
