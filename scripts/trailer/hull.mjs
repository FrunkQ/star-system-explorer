// A megastructure's hull alone, as gpu-hull.ts draws it: stills to judge it by, a fly-in, and how long a frame takes. No app
// and no kernel.
//   node scripts/trailer/hull.mjs --out DIR [--shots SHOTS.json] [--only NAME] [--size 1920x1080] [--gpu] [--full] [--time MS]
// SHOTS.json: see hull/main.ts `Shot`; a shot with `frames` and `to` goes evenly to it (its distance by equal steps of size)
// and writes name/001.png onwards. --full draws all that a good card is given, on whatever there is. --gpu is for Chrome on Alex's PC (one job at a time, through the PC lock).
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { chromium, serve } from "../../tests/ui/harness.mjs";

const arg = (n, or) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : or);
const gpu = process.argv.includes("--gpu");
const [out, only, time] = [arg("out"), arg("only"), Number(arg("time", gpu ? 2000 : 0))];
const [width, height] = arg("size", "1280x720").split("x").map(Number);
const shots = JSON.parse(readFileSync(arg("shots", "scripts/trailer/hull/shots.json"), "utf8"));
const { other } = JSON.parse(readFileSync("packs/base-ships/pack.json", "utf8")).provides;
const dir = mkdtempSync(join(tmpdir(), "hull-"));
await build({ root: "scripts/trailer/hull", base: "./", logLevel: "error", build: { outDir: dir, emptyOutDir: true, chunkSizeWarningLimit: 8000 } });
const server = await serve(dir);
const browser = await chromium.launch(gpu ? { channel: "chrome", headless: false, args: ["--force_high_performance_gpu", "--use-webgpu-power-preference=default-high-performance", "--enable-unsafe-webgpu", "--disable-frame-rate-limit", "--disable-gpu-vsync"] } : {});
let bad = 0;
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(600000);
  page.on("pageerror", (e) => (bad++, console.log(`page: ${e.message}`)));
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && !/No available adapters|not available, running|GPU stall/.test(m.text()) && !/favicon/.test(m.location().url) && (bad++, console.log(m.text().slice(0, 3000))));
  await page.goto(server.base);
  await page.waitForFunction(() => window.__open);
  console.log(`drawing on ${await page.evaluate(([w, h, p, full]) => window.__open(w, h, p, full), [width, height, { hull_districts: other.hull_districts, hull_styles: other.hull_styles }, process.argv.includes("--full")])}`);
  for (const [name, { frames = 1, to = {}, ...from }] of Object.entries(shots)) {
    if (only && !name.match(only)) continue;
    let r;
    for (let i = 0; i < frames; i++) {
      const t = frames > 1 ? i / (frames - 1) : 0;
      const mix = (k) => (to[k] === undefined ? {} : { [k]: k === "dist" && from[k] > 0 && to[k] > 0 ? from[k] * (to[k] / from[k]) ** t : from[k] + (to[k] - from[k]) * t });
      const t0 = Date.now();
      r = await page.evaluate((s) => window.__shot(s), { ...from, ...Object.assign({}, ...["dist", "pitch", "yaw", "lift", "fov"].map(mix)), time_ms: frames > 1 ? 0 : time });
      r.s = (Date.now() - t0) / 1000;
      const file = frames > 1 ? join(out, name, `${String(i + 1).padStart(3, "0")}.png`) : join(out, `${name}.png`);
      mkdirSync(join(file, ".."), { recursive: true });
      await page.screenshot({ path: file });
    }
    console.log(name, Object.entries(r).map(([k, v]) => `${k} ${typeof v === "number" ? Math.round(v * 100) / 100 : v}`).join(", "));
  }
} finally {
  await browser.close();
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
process.exit(bad ? 1 : 0);
