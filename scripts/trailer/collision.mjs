#!/usr/bin/env node
// Films two galaxies colliding (timescale sequence, shot 1): the galaxy level in True, run by its own time bar at 100
// million years a second, frame by frame on a clock this script holds, so the film is smooth whatever the machine.
// A record for people, never a test gate. Films go to project files, never the repo.
//
//   npm run shell:build (scripts/build-shell.sh), then
//   node scripts/trailer/collision.mjs --out DIR [--from 8.6] [--to 9.5] [--rate 0.1] [--fps 30] [--scale 1]
//        [--universe h2] [--halo u:h2/cell:-1.0.0/halo:0] [--seen Tilted] [--gpu --channel chrome] [--every 1] [--height 1353] [--notches 0] [--base https://v4.starsystemx.com]
//
// The window is 1353 tall so the picture between the bars is 1920 by 1080; --scale 2 films it at 3840 by 2160.
// Writes DIR/frames/*.png, DIR/collision.mp4 (needs ffmpeg on PATH; --no-cut leaves the frames) and DIR/report.json.
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { GPU_ARGS } from "./match-frame.mjs";
import { mainPictureBox, view } from "../../tests/ui/nav.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const flag = (k) => argv.includes(k);
const out = resolve(arg("--out", "/tmp/collision"));
const [from, to, rate, fps, scale, every] = [["--from", 8.6], ["--to", 9.5], ["--rate", 0.1], ["--fps", 30], ["--scale", 1], ["--every", 1]].map(([k, d]) => Number(arg(k, d)));
const seed = arg("--universe", "h2");
const halo = arg("--halo", `u:${seed}/cell:-1.0.0/halo:0`);
mkdirSync(join(out, "frames"), { recursive: true });
const t0 = Date.now();
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(4), ...a);

const base = arg("--base");
const port = 9800 + Math.floor(Math.random() * 90);
const server = base ? null : spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
if (server) await new Promise((r) => setTimeout(r, 1500));
const browser = await chromium.launch({ headless: !flag("--headed"), ...(arg("--channel") ? { channel: arg("--channel") } : {}), args: flag("--gpu") ? GPU_ARGS : [] });
const report = { at: new Date().toISOString(), halo, from, to, rate, fps, scale, errors: [], frames: 0 };
try {
  const page = await (await browser.newContext({ viewport: { width: 1920, height: Number(arg("--height", "1353")) }, deviceScaleFactor: scale })).newPage();
  page.on("pageerror", (e) => report.errors.push(e.message.split("\n")[0]));
  await page.addInitScript((u) => {
    // The universe a fresh campaign opens in (campaign-store.ts NEXT_UNIVERSE_KEY), only while nothing is kept.
    if (!localStorage.getItem("sse4.campaign")) localStorage.setItem("sse4.campaign.next-universe", JSON.stringify(u));
  }, { id: seed, seed });
  // The held clock: once `hold()`, animation frames and performance.now move only by `step(ms)`.
  await page.addInitScript(() => {
    const raf = globalThis.requestAnimationFrame.bind(globalThis);
    const caf = globalThis.cancelAnimationFrame.bind(globalThis);
    const now = performance.now.bind(performance);
    let held = null;
    let n = 1e9;
    let queue = new Map();
    performance.now = () => held ?? now();
    globalThis.requestAnimationFrame = (f) => (held === null ? raf(f) : (queue.set(++n, f), n));
    globalThis.cancelAnimationFrame = (id) => void (queue.delete(id) || caf(id));
    globalThis.__film = {
      hold: () => (held = now()),
      step: (ms) => {
        held += ms;
        const q = queue;
        queue = new Map();
        for (const f of q.values()) f(held);
      },
    };
  });
  await page.goto(`${base ?? `http://localhost:${port}`}/#chart/galaxy//${encodeURIComponent(halo)}`);
  await page.locator("[data-frame-time]").waitFor({ timeout: 120000 });
  log("galaxy open");
  report.gpu = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const x = gl?.getExtension("WEBGL_debug_renderer_info");
    return { webgpu: !!navigator.gpu, renderer: x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : null };
  });
  await view(page, "View style", "True");
  await page.locator('[data-galaxy-3d][data-look="true"]').waitFor({ timeout: 60000 });
  if (arg("--seen")) await view(page, "Seen from", arg("--seen"));
  // Closer in: one wheel press over the galaxy's middle per notch.
  const near = await mainPictureBox(page);
  await page.mouse.move(near.x + near.width / 2, near.y + near.height / 2);
  for (let i = 0; i < Number(arg("--notches", "0")); i++) (await page.mouse.wheel(0, -100), await page.waitForTimeout(150));
  const idle = () => page.waitForFunction(() => !document.querySelector("[data-frame-time][data-busy]"), null, { timeout: 60000, polling: 50 });
  const date = page.locator("[data-frame-date]");
  await date.fill(String(from));
  await date.press("Enter");
  await page.waitForTimeout(500);
  await idle();
  await page.locator("[data-run-pace]").selectOption(String(rate));
  await page.waitForTimeout(Number(arg("--settle", "8000")));
  await page.screenshot({ path: join(out, "window.png") });
  const box = await mainPictureBox(page);
  report.tier = await page.locator("[data-galaxy-3d]").getAttribute("data-tier");
  report.box = box;
  log("set", JSON.stringify(box), report.tier, JSON.stringify(report.gpu));
  await page.evaluate(() => globalThis.__film.hold());
  await page.evaluate(() => document.querySelector("[data-run]").click());
  await page.addStyleTag({ content: `html,body{background:#000!important} body *{visibility:hidden!important} [data-galaxy-3d] canvas{visibility:visible!important}` });
  const n = Math.round(((to - from) / rate) * fps);
  for (let i = 0; i < n; i++) {
    await page.evaluate((ms) => globalThis.__film.step(ms), 1000 / fps);
    await idle();
    if (i % every) continue;
    // Two real frames, so the picture on screen is the moment just stepped to.
    await page.evaluate(() => new Promise((r) => setTimeout(r, 0)));
    await page.screenshot({ path: join(out, "frames", `${String(report.frames++).padStart(5, "0")}.png`), clip: box });
    if (i % (30 * every) === 0) log(i, n, await page.locator("[data-galaxy-3d]").getAttribute("data-moment"));
  }
} catch (e) {
  report.failed = String(e).slice(0, 800);
  for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: join(out, "failed.png") }).catch(() => {});
} finally {
  await browser.close();
  server?.kill();
}
report.base = base ?? "local build";
report.seconds = Math.round((Date.now() - t0) / 1000);
writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
if (!report.failed && !flag("--no-cut"))
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(fps / every), "-i", join(out, "frames", "%05d.png"), "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-crf", "14", "-pix_fmt", "yuv420p", join(out, "collision.mp4")]);
process.exitCode = report.failed ? 1 : 0;
