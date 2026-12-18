#!/usr/bin/env node
// Film the Grand Zoom's seams frame by frame (GZB0): open the Solar System, open the Grand Zoom by link down to a
// place, wait until every level is ready, then hold picture time (CLK4) and step the journey at a fixed rate, saving a
// frame every few steps and every step inside a seam, with the player's state beside each (time, rung, the layers shown
// and their opacity). Writes <out>/frames/*.png, <out>/frames.json and <out>/sheet.html (the seams side by side), so a
// join can be looked at frame by frame instead of guessed from a real-time recording.
//
//   node scripts/trailer/seams.mjs [--base URL] [--out dir] [--fps 30] [--every 6]
//        [--gpu --channel chrome]
// Without --base it serves packages/shell/dist itself. A record, never a gate.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { GPU_ARGS, clockScript, at } from "./match-frame.mjs";
import { LADDER_DATE } from "./ladder-rungs.mjs";
import { more } from "../../tests/ui/nav.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const args = process.argv.slice(2);
const arg = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const flag = (k) => args.includes(k);
const out = resolve(arg("--out", "/tmp/gz-seams"));
const fps = Number(arg("--fps", "30"));
const every = Number(arg("--every", "6"));
const to = arg("--to", "world");
let base = arg("--base", "");
let server = null;
if (!base) {
  const port = 4300 + Math.floor(Math.random() * 500);
  server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
  base = `http://localhost:${port}/`;
  await new Promise((r) => setTimeout(r, 1500));
}
mkdirSync(join(out, "frames"), { recursive: true });
const launch = { headless: !flag("--headed"), ...(arg("--channel") ? { channel: arg("--channel") } : {}), ...(flag("--gpu") ? { args: GPU_ARGS } : {}) };
const browser = await chromium.launch(launch);
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await context.addInitScript(clockScript(at(LADDER_DATE)));
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message.split("\n")[0]));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const records = [];
try {
  await page.goto(base);
  await page.waitForSelector('[data-door="sol"]:not([disabled])', { timeout: 180000 });
  await page.locator('[data-door="sol"]').click();
  await page.waitForSelector("[data-motion]", { timeout: 300000 });
  const sys = await page.evaluate(() => document.querySelector("[data-body]")?.getAttribute("data-body")?.split("/").slice(0, 2).join("/") ?? "");
  log("Sol open", sys);
  // The Grand Zoom down to the place in front (More > Grand Zoom), as a GM opens it.
  await more(page, "Grand Zoom");
  await page.waitForSelector("[data-journey-player]", { timeout: 180000 });
  log("player open");
  const t0 = Date.now();
  await page.waitForFunction(() => document.querySelector("[data-journey-go]")?.textContent?.trim() === "Zoom in", null, { timeout: 900000, polling: 1000 });
  log(`every level ready after ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  await page.evaluate(() => globalThis.ssePictureTime.hold());
  await page.locator("[data-journey-go]").click();
  const state = () =>
    page.evaluate(() => {
      const p = document.querySelector("[data-journey-player]");
      const layers = [...document.querySelectorAll("[data-journey-layer]")].filter((l) => !l.classList.contains("hidden")).map((l) => ({ rung: l.getAttribute("data-journey-layer"), opacity: Number(getComputedStyle(l).opacity), z: Number(getComputedStyle(l).zIndex) || 0, picture: l.getAttribute("data-picture") }));
      return {
        t: Number(p?.getAttribute("data-journey-t") ?? "0"),
        rung: p?.getAttribute("data-journey-rung"),
        room: p?.getAttribute("data-journey-room"),
        waiting: p?.getAttribute("data-journey-waiting"),
        done: !!p?.hasAttribute("data-journey-done"),
        dip: !!document.querySelector("[data-journey-dip]"),
        width: document.querySelector("[data-journey-width]")?.textContent ?? "",
        go: document.querySelector("[data-journey-go]")?.textContent?.trim(),
        layers,
      };
    });
  let n = 0;
  let lastShot = -1e9;
  for (let step = 0; step < 60 * fps; step++) {
    await page.evaluate((ms) => globalThis.ssePictureTime.step(ms), 1000 / fps);
    const s = await state().catch(() => null);
    if (!s) break;
    const inSeam = s.layers.length > 1 || s.dip;
    if (inSeam || step - lastShot >= every) {
      const file = `f${String(n).padStart(4, "0")}.png`;
      await page.screenshot({ path: join(out, "frames", file) });
      records.push({ step, file, seam: inSeam, ...s });
      lastShot = step;
      n++;
    }
    if (s.go === "Go on") await page.locator("[data-journey-go]").click();
    if (s.done) break;
    if (s.waiting) log(`held before ${s.waiting} at t ${s.t}`);
  }
  // The end: the place behind, a second on.
  await page.evaluate(() => globalThis.ssePictureTime.release());
  await page.waitForTimeout(3000);
  await page.screenshot({ path: join(out, "frames", "end.png") });
  records.push({ file: "end.png", end: true });
} catch (e) {
  errors.push(`script: ${e.message.split("\n")[0]}`);
  await page.screenshot({ path: join(out, "frames", "fail.png") }).catch(() => {});
}
writeFileSync(join(out, "frames.json"), JSON.stringify({ base, to, fps, errors, records }, null, 1));
const cells = records.map((r) => `<figure${r.seam ? ' class="seam"' : ""}><img src="frames/${r.file}" loading="lazy"><figcaption>${r.end ? "end" : `t ${r.t} ${r.rung}${r.room ? ` room ${r.room}` : ""} ${r.layers.map((l) => `${l.rung}:${l.opacity.toFixed(2)}`).join(" ")} ${r.width}`}</figcaption></figure>`).join("");
writeFileSync(join(out, "sheet.html"), `<!doctype html><meta charset=utf-8><style>body{background:#111;color:#ddd;font:12px sans-serif;display:flex;flex-wrap:wrap;gap:6px}figure{margin:0;width:320px}figure.seam{outline:2px solid #c60}img{width:100%}</style>${cells}`);
log(`${records.length} frames, errors: ${errors.length ? errors.join(" | ") : "none"}`);
await browser.close();
server?.kill();
