// Craft from the packs, each alone in sunlight, as True draws them beside a world: stills to judge a hull by, and how long
// a frame takes (the middling one of two seconds'). No app and no kernel, so a change to the look is seen in seconds.
//   node scripts/trailer/craft.mjs --out DIR --shots SHOTS.json [--only NAME] [--size 1920x1080] [--gpu] [--root OTHER_CHECKOUT]
// A design is a pack's own id, "rocket:falcon-9-ft5" or "assembly:iss:2011-05-30" (as it stood that day).
// SHOTS.json: { "name": { "design": "dunlin", "yaw": 45, "pitch": 15, "dist": -1.8, "sun": [0.4, 0.7, 0.5], "wear": 0.3,
//   "frames": 12, "to": { "yaw": 60, "dist": 12 } } }. `dist` is metres, or the craft's own radii below 0; with `frames` the
// camera goes evenly from the shot to `to` and writes name/01.png onwards.
// --gpu is for Chrome on Alex's PC (one job at a time, through the PC lock), with no window unless --window asks for one:
// each picture made a visible one flash between two sizes there. --root draws another checkout, for a
// before: copy scripts/trailer/craft into it first.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build } from "vite";
import { chromium, serve } from "../../tests/ui/harness.mjs";

const arg = (n, or) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : or);
const gpu = process.argv.includes("--gpu");
const [out, root, only] = [arg("out"), resolve(arg("root", ".")), arg("only")];
const [width, height] = arg("size", "1280x720").split("x").map(Number);
const shots = JSON.parse(readFileSync(arg("shots"), "utf8"));
const json = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));
const FLOWN = "store-packs/spaceflight-parts/builds";
const packs = {
  parts: json("packs/base-parts/pack.json"),
  ships: json("packs/base-ships/pack.json"),
  stack: [json("packs/base-parts/pack.json"), json("packs/space-opera/pack.json"), ...readdirSync(join(root, "store-packs")).filter((p) => existsSync(join(root, "store-packs", p, "pack.json"))).map((p) => json(`store-packs/${p}/pack.json`)).filter((p) => p.provides?.other?.designs || p.provides?.other?.palette)],
  held: ["craft-parts.json", "parts.json", "rockets.json", "studies.json"].flatMap((f) => json(`${FLOWN}/${f}`).parts ?? []),
  rockets: json(`${FLOWN}/rockets.json`).rockets,
  assemblies: ["iss.json", "mir.json", "tiangong.json"].map((f) => json(`${FLOWN}/${f}`)),
};
const dir = mkdtempSync(join(tmpdir(), "craft-"));
await build({ root: join(root, "scripts/trailer/craft"), base: "./", logLevel: "error", build: { outDir: dir, emptyOutDir: true, chunkSizeWarningLimit: 8000 } });
const server = await serve(dir);
const browser = await chromium.launch(gpu ? { channel: "chrome", headless: !process.argv.includes("--window"), args: ["--force_high_performance_gpu", "--use-webgpu-power-preference=default-high-performance", "--enable-unsafe-webgpu", "--disable-frame-rate-limit", "--disable-gpu-vsync"] } : {});
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on("pageerror", (e) => console.log(`page: ${e.message}`));
  await page.goto(server.base);
  await page.waitForFunction(() => window.__open);
  console.log(`drawing on ${await page.evaluate(([w, h, p]) => window.__open(w, h, p), [width, height, packs])}`);
  for (const [name, { frames = 1, to = {}, ...from }] of Object.entries(shots)) {
    if (only && !name.match(only)) continue;
    const times = [];
    for (let i = 0; i < frames; i++) {
      const t = frames > 1 ? i / (frames - 1) : 0;
      const mix = (k, or) => (from[k] ?? or) + ((to[k] ?? from[k] ?? or) - (from[k] ?? or)) * t;
      const at = from.at && to.at ? from.at.map((v, k) => v + (to.at[k] - v) * t) : from.at;
      const r = await page.evaluate((s) => window.__shot(s), { ...from, yaw: mix("yaw", 45), pitch: mix("pitch", 15), dist: mix("dist", -1.8), fov: mix("fov", 35), time_ms: frames > 1 ? 0 : 2000, ...(at ? { at } : {}) });
      times.push(r.ms);
      const file = frames > 1 ? join(out, name, `${String(i + 1).padStart(2, "0")}.png`) : join(out, `${name}.png`);
      mkdirSync(join(file, ".."), { recursive: true });
      await page.screenshot({ path: file });
    }
    console.log(`${name}: ${Math.round((times.reduce((a, b) => a + b, 0) / times.length) * 100) / 100} ms a frame`);
  }
} finally {
  await browser.close();
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
