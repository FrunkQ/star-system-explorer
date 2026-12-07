#!/usr/bin/env node
// The grand zoom timer and recorder (thread "Record the grand zoom in every view", 7 Dec 2026). From a cold start of
// the app it times how long until each level of the zoom ladder is drawn, top (the cosmic web) to bottom (inside a
// cave), records the whole walk as one video per view style, and finds the "joins": where one level hands to the
// next, how long the screen waited, whether it went blank, and how much the picture jumped. A record for people,
// never a test gate (speed targets are soft; picture judgements wait). Not part of CI or scripts/check.sh.
//
//   node scripts/trailer/grand-zoom.mjs --out DIR [--styles True,Chart,3D,Wireframe] [--base URL]
//        [--gpu --channel chrome]          real GPU (AC-ProArt: GPU_ARGS picks the RTX 4070)
//        [--igpu]                          with --gpu, leave out --force_high_performance_gpu (the AMD 890M on AC-ProArt)
//        [--phone] [--cpu 4]               phone stand-in: 390x844 at 3x, touch, no WebGPU (so WebGL2, the phones'
//                                          path), page CPU slowed --cpu times (default 4 with --phone)
//        [--levels id,id] [--no-journey] [--no-warm] [--zoom-ms 3000]
//
// Per style it opens a fresh browser context (an empty cache: a cold start), opens the Solar System by its door, then
// walks the levels in LEVELS top to bottom by their place links (ladder-rungs.mjs), selecting the style where the
// level offers it, waits until the level is drawn (no "working" words, a picture on the canvas that has stopped filling in), and zooms in with
// the wheel for --zoom-ms so the video moves. Then, unless --no-warm, it walks down a second time on the same page:
// the second walk shows what is kept, i.e. what could be built ahead of the camera. Unless --no-journey it also films
// the one continuous zoom on main (the journey player, cosmic web to galaxies nearby, `film=1`).
//
// Writes, under DIR: `<style>/walk.webm` (the video), `<style>/timeline.json` (every level's start, drawn and zoom
// times, relative to the video), `<style>/joins.json` and `<style>/joins/*.png` (three frames per join: last frame of
// the level above, the worst frame in the hand-over, the first drawn frame below), `<style>/overview.mp4` (the walk
// at 4x speed, 640 px, small enough to share), `report.json` (all of it, plus the machine and GPU), `sheet.html` and
// `sheet.png` (the contact sheet). Needs ffmpeg on PATH for the joins and the overview; without it the videos and
// timings are still written.
//
// Pictures and videos go to project files sse4/handover-screens/GZT-screens/, never the repo.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { cpus, totalmem } from "node:os";
import { GPU_ARGS, clockScript, at } from "./match-frame.mjs";
import { RUNGS, LADDER_DATE, onTheGround } from "./ladder-rungs.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const argv = process.argv.slice(2);
const arg = (k, d) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : d;
};
const flag = (k) => argv.includes(k);
const list = (k, d) => (arg(k, "") || d).split(",").filter(Boolean);
const out = resolve(arg("--out", "grand-zoom-out"));
const styles = list("--styles", "True,Chart,3D,Wireframe");
const phone = flag("--phone");
const cpuRate = Number(arg("--cpu", phone ? "4" : "1"));
const zoomMs = Number(arg("--zoom-ms", "3000"));

/** The grand zoom's levels, top to bottom: one chain from the cosmic web down to a cave on the Moon (rung ids from
 * ladder-rungs.mjs). The descent from orbit to the ground has no view yet, so world to ground is a cut. */
const LEVELS = list("--levels", "cosmic-web,galaxies-nearby,galaxy,local-stars,system,earth,moon,cave-mouth,cave-inside");

let base = arg("--base", "");
let server = null;
if (!base) {
  if (!existsSync("packages/shell/dist/index.html")) throw new Error("no packages/shell/dist: build first (npm run build), or pass --base");
  const port = 9600 + Math.floor(Math.random() * 90);
  base = `http://localhost:${port}/`;
  server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 400));
}
const launch = { headless: !flag("--headed"), ...(arg("--channel") ? { channel: arg("--channel") } : {}) };
if (flag("--gpu")) launch.args = flag("--igpu") ? GPU_ARGS.filter((a) => a !== "--force_high_performance_gpu") : GPU_ARGS;
const VIEW = phone ? { width: 390, height: 844 } : { width: 1400, height: 900 };
const VIDEO = phone ? { width: 390, height: 844 } : { width: 1400, height: 900 };
const hasFfmpeg = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" }).status === 0;

// Words a view shows while it is still working something out (as ladder.mjs, plus the journey's and Land's).
const BUSY = /Reading the galaxies|Reading surfaces|Focussing on|is being read|Drawing the|Working out|Loading|Baking|Getting ready|Landing|Coming down/;
const CONTROLS = ".viewbar [data-view-controls], [data-view-controls]";

const now = () => performance.now();

async function gpuOf(page) {
  return page.evaluate(async () => {
    const o = {};
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      o.webgl = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl ? gl.getParameter(gl.RENDERER) : "none";
    } catch (e) {
      o.webgl = `error: ${e.message}`;
    }
    try {
      const a = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
      o.webgpu = a ? [a.info?.vendor, a.info?.architecture, a.info?.description].filter(Boolean).join(" ") || "adapter" : "none";
    } catch (e) {
      o.webgpu = `error: ${e.message}`;
    }
    return o;
  });
}

/** The view's own picture: the biggest visible canvas, or, where a view draws in the page (galaxies nearby and the
 * local star map draw SVG), the biggest picture-sized SVG. Inside the window only. */
async function mainCanvasBox(page) {
  return page.evaluate(() => {
    let best = null;
    let area = 0;
    const W = innerWidth;
    const H = innerHeight;
    document.querySelectorAll("canvas, svg").forEach((c) => {
      if (c.tagName.toLowerCase() === "svg" && c.closest("svg") !== c) return;
      const q = c.getBoundingClientRect();
      const x = Math.max(0, q.x);
      const y = Math.max(0, q.y);
      const r = { x, y, width: Math.min(W, q.x + q.width) - x, height: Math.min(H, q.y + q.height) - y };
      const s = getComputedStyle(c);
      const a = r.width * r.height;
      const min = c.tagName.toLowerCase() === "svg" ? 150 : 50;
      if (a > area && s.visibility !== "hidden" && s.display !== "none" && r.width > min && r.height > min) ((area = a), (best = r));
    });
    return best;
  });
}

/** The view's canvas region, read from a screenshot (so WebGPU canvases read too): a 32 by 32 grey thumbnail `v` for
 * change, and `ink`, the share of full-size pixels that stand out from the picture's middle grey by over 0.08. A
 * thumbnail alone averages a sparse sky (a few galaxies, dots of stars) into flat black; `ink` still sees them. */
async function thumb(page) {
  const box = await mainCanvasBox(page);
  if (!box) return null;
  const png = await page.screenshot({ clip: box, timeout: 15000 }).catch(() => null);
  if (!png) return null;
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const big = document.createElement("canvas");
    big.width = img.width;
    big.height = img.height;
    const G = big.getContext("2d");
    G.drawImage(img, 0, 0);
    const all = G.getImageData(0, 0, img.width, img.height).data;
    const grey = [];
    for (let i = 0; i < all.length; i += 8) grey.push((all[i] + all[i + 1] + all[i + 2]) / 765);
    const mid = [...grey].sort((x, y) => x - y)[grey.length >> 1] ?? 0;
    const ink = grey.filter((x) => Math.abs(x - mid) > 0.08).length / Math.max(1, grey.length);
    const t = document.createElement("canvas");
    t.width = t.height = 32;
    const g = t.getContext("2d");
    g.drawImage(img, 0, 0, 32, 32);
    const d = g.getImageData(0, 0, 32, 32).data;
    const v = [];
    for (let i = 0; i < d.length; i += 4) v.push((d[i] + d[i + 1] + d[i + 2]) / 765);
    return { v, ink };
  }, png.toString("base64"));
}
const diff = (a, b) => {
  const x = a?.v ?? a;
  const y = b?.v ?? b;
  return x && y ? x.reduce((s, q, i) => s + Math.abs(q - y[i]), 0) / x.length : 1;
};

/** Mean and spread of a thumbnail: a blank view (one flat colour, or nothing yet) has almost no spread. */
const statsOf = (t) => {
  const a = t?.v;
  if (!a) return { m: 0, sd: 0 };
  const m = a.reduce((s, x) => s + x, 0) / a.length;
  return { m, sd: Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length) };
};

/** Wait until the level is drawn: no busy words, and the view's canvas holds a picture (not one flat colour: some contrast, or
 * a sprinkle of bright points on black) that has stopped changing. A view that keeps moving on its own (the web's slow turn, a playing clock) never stands still, so
 * "stopped changing" also passes when its overall brightness and contrast hold steady across half a second, which a
 * turning picture keeps and a picture still filling in does not. `drawn_s` is when the first of those two samples
 * was taken. */
async function drawn(page, limitMs) {
  const t0 = now();
  const seen = { busy_s: null, drawn_s: null, contrast: 0, timed_out: false, moving: false };
  await page.waitForFunction((src) => !new RegExp(src).test(document.querySelector("main, .app, body")?.innerText ?? ""), BUSY.source, { timeout: limitMs, polling: 200 }).catch(() => (seen.timed_out = true));
  seen.busy_s = Math.round(((now() - t0) / 1000) * 10) / 10;
  let prev = await thumb(page);
  let prevAt = now();
  while (now() - t0 < limitMs) {
    await page.waitForTimeout(500);
    const cur = await thumb(page);
    const a = statsOf(prev);
    const b = statsOf(cur);
    const still = diff(cur, prev) < 0.02;
    const steady = Math.abs(a.m - b.m) < 0.006 && Math.abs(a.sd - b.sd) < 0.006;
    if (cur && (b.sd > 0.012 || cur.ink > 0.0004) && (still || steady)) {
      seen.contrast = Math.round(b.sd * 1000) / 1000;
      seen.ink = Math.round(cur.ink * 10000) / 10000;
      seen.moving = !still;
      seen.drawn_s = Math.round(((prevAt - t0) / 1000) * 10) / 10;
      return seen;
    }
    prev = cur;
    prevAt = now();
  }
  seen.timed_out = true;
  seen.contrast = Math.round(statsOf(prev).sd * 1000) / 1000;
  seen.drawn_s = Math.round(((now() - t0) / 1000) * 10) / 10;
  return seen;
}

async function styleGroup(page) {
  const scope = page.locator(CONTROLS).first();
  let g = scope.getByRole("group", { name: "View style", exact: true });
  if (!(await g.isVisible().catch(() => false)) && (await scope.locator("[data-view-more]").count().catch(() => 0))) {
    await scope.locator("[data-view-more]").click().catch(() => {});
    g = scope.getByRole("group", { name: "View style", exact: true });
  }
  return (await g.count().catch(() => 0)) ? g : null;
}

/** Press the style on this level if offered; says what happened. */
async function useStyle(page, style) {
  const g = await styleGroup(page);
  if (!g) return "no style choice";
  const b = g.getByRole("button", { name: style, exact: true });
  if (!(await b.count().catch(() => 0))) return "not offered";
  if (await b.isDisabled({ timeout: 2000 }).catch(() => false)) return `greyed: ${(await b.getAttribute("title")) ?? ""}`;
  if ((await b.getAttribute("aria-pressed")) !== "true") await b.click({ timeout: 5000 }).catch(() => {});
  return "shown";
}

/** The wheel over the view's canvas for `ms`, a little at a time, so the video zooms in. */
async function zoomIn(page, ms) {
  const box = await mainCanvasBox(page);
  if (!box) return;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const steps = Math.max(1, Math.round(ms / 100));
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, -60);
    await page.waitForTimeout(100);
  }
}

async function openSolTimed(page, rec) {
  const t0 = now();
  await page.goto(base);
  await page.waitForSelector('[data-door="sol"]:not([disabled])', { timeout: 180000 });
  rec.app_ready_s = (now() - t0) / 1000;
  const t1 = now();
  await page.locator('[data-door="sol"]').click();
  await page.waitForSelector("[data-motion]", { timeout: 300000 });
  rec.sol_open_s = (now() - t1) / 1000;
  rec.cold_to_sol_s = (now() - t0) / 1000;
}

async function goTo(page, hash) {
  if (/~surface/.test(hash)) {
    // Land does not follow a new site link in place (ladder.mjs): a landing link is opened as a page load.
    await page.goto("about:blank");
    await page.goto(`${base}${hash}`);
    return "reload";
  }
  // Set the link and go straight on: the timing starts here, and the view's own busy words and picture say when it
  // is drawn (waiting for the address bar to read back the link cost up to 30 s where the app rewrites it).
  await page.evaluate((h) => (location.hash = h), hash);
  await page.waitForTimeout(150);
  return "link";
}

/** One walk down the levels on `page`; events go on `tl` with times from `v0` (the video's start). */
async function walk(page, ctx, style, tl, v0, pass) {
  const rows = [];
  for (const id of LEVELS) {
    const rung = RUNGS.find((r) => r.id === id);
    if (!rung || rung.missing) continue;
    const row = { level: id, title: rung.title, pass, style };
    const t0 = now();
    tl.push({ t: (t0 - v0) / 1000, kind: "level", level: id, pass });
    try {
      row.how = await goTo(page, rung.hash(ctx));
      // The same session's worker after a reload: the kernel asks in prepare use the newest one.
      if (rung.prepare) await rung.prepare(page, ctx, row);
      row.style_state = await useStyle(page, style);
      const seen = await drawn(page, rung.waitMs ?? 240000);
      Object.assign(row, seen);
      row.build_s = Math.round(((now() - t0) / 1000) * 10) / 10;
      tl.push({ t: (now() - v0) / 1000, kind: "drawn", level: id, pass });
      await zoomIn(page, zoomMs);
      tl.push({ t: (now() - v0) / 1000, kind: "zoomed", level: id, pass });
    } catch (e) {
      row.error = String(e.message).split("\n")[0];
      row.build_s = Math.round(((now() - t0) / 1000) * 10) / 10;
      tl.push({ t: (now() - v0) / 1000, kind: "failed", level: id, pass });
    }
    console.log(`  ${pass} ${style} ${id}: ${row.error ? `FAILED ${row.error}` : `${row.build_s} s${row.timed_out ? " (timed out)" : ""}, style ${row.style_state}`}${row.note ? ` [${row.note}]` : ""}`);
    rows.push(row);
  }
  return rows;
}

/** Joins from the video: a row of 32x18 grey frames at 10 fps, read through ffmpeg. */
function framesOf(video) {
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", video, "-vf", "fps=10,scale=32:18,format=gray", "-f", "rawvideo", "-"], { maxBuffer: 1 << 30 });
  if (r.status !== 0) return [];
  const n = 32 * 18;
  const f = [];
  for (let i = 0; i + n <= r.stdout.length; i += n) {
    const v = [];
    for (let j = 0; j < n; j++) v.push(r.stdout[i + j] / 255);
    f.push(v);
  }
  return f;
}
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
function frameAt(video, t, file) {
  spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.max(0, t)), "-i", video, "-frames:v", "1", "-vf", "scale=480:-2", file]);
}

/** For each change of level (one level's zoom end to the next level's drawn), what the screen did meanwhile. */
function findJoins(video, tl, dir) {
  const frames = framesOf(video);
  const fps = 10;
  const joins = [];
  mkdirSync(join(dir, "joins"), { recursive: true });
  const ev = tl.filter((e) => e.pass === "cold" || e.pass === "warm");
  for (let i = 0; i < ev.length; i++) {
    if (ev[i].kind !== "level") continue;
    const prevEnd = [...ev.slice(0, i)].reverse().find((e) => e.kind === "zoomed" || e.kind === "failed");
    const drawnAt = ev.slice(i).find((e) => e.level === ev[i].level && (e.kind === "drawn" || e.kind === "failed"));
    if (!drawnAt) continue;
    const from = prevEnd?.level ?? "(start)";
    const t0 = prevEnd ? prevEnd.t : ev[i].t;
    const t1 = drawnAt.t;
    const a = Math.max(0, Math.floor(t0 * fps));
    const b = Math.min(frames.length - 1, Math.ceil(t1 * fps));
    let blank = 0;
    let worst = { d: 0, k: a };
    let darkest = { m: 2, k: a };
    for (let k = a; k <= b; k++) {
      const m = mean(frames[k] ?? [0]);
      if (m < 0.03) blank++;
      if (m < darkest.m) darkest = { m, k };
      if (k > a) {
        const d = diff(frames[k], frames[k - 1]);
        if (d > worst.d) worst = { d, k };
      }
    }
    const before = frames[a];
    const after = frames[b];
    const j = {
      pass: ev[i].pass,
      from,
      to: ev[i].level,
      video_t: Math.round(t0 * 10) / 10,
      wait_s: Math.round((t1 - t0) * 10) / 10,
      blank_s: Math.round((blank / fps) * 10) / 10,
      biggest_jump: Math.round(worst.d * 100) / 100,
      jump_at: Math.round((worst.k / fps) * 10) / 10,
      brightness_before: before ? Math.round(mean(before) * 100) / 100 : null,
      brightness_after: after ? Math.round(mean(after) * 100) / 100 : null,
      failed: drawnAt.kind === "failed",
    };
    const name = `${j.pass}-${String(joins.length + 1).padStart(2, "0")}-${from}-to-${j.to}`;
    const pick = j.blank_s > 0 ? darkest.k / fps : worst.k / fps;
    frameAt(video, t0 - 0.2, join(dir, "joins", `${name}-a-before.png`));
    frameAt(video, pick, join(dir, "joins", `${name}-b-worst.png`));
    frameAt(video, t1 + 0.3, join(dir, "joins", `${name}-c-after.png`));
    j.frames = ["a-before", "b-worst", "c-after"].map((s) => `joins/${name}-${s}.png`);
    joins.push(j);
  }
  return joins;
}

async function journeyRun(browser, dir, rep) {
  // The one continuous zoom on main: the journey player, web to galaxies nearby, filmed (never travels on coarse).
  mkdirSync(dir, { recursive: true });
  const context = await browser.newContext({ viewport: VIEW, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : {}), recordVideo: { dir, size: VIDEO } });
  await context.addInitScript(clockScript(at(LADDER_DATE)));
  if (phone) await context.addInitScript(() => Object.defineProperty(navigator, "gpu", { value: undefined, configurable: true }));
  const page = await context.newPage();
  if (cpuRate > 1) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: cpuRate });
  const r = {};
  const t0 = now();
  try {
    await page.goto(`${base}#chart/cluster?from=web&film=1`);
    await page.waitForSelector("[data-journey-layer]", { timeout: 180000 });
    r.player_s = (now() - t0) / 1000;
    // Ready when every level on the place line is inked in.
    await page.waitForFunction(() => {
      const l = [...document.querySelectorAll("[data-journey-layer]")];
      return l.length > 0 && l.every((x) => x.hasAttribute("data-ready"));
    }, null, { timeout: 300000 });
    r.ready_s = (now() - t0) / 1000;
    const go = page.getByRole("button", { name: /Zoom in|Go on/ }).first();
    const t1 = now();
    await go.click({ timeout: 10000 }).catch(() => page.keyboard.press("Space"));
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(6000);
      await page.keyboard.press("Space").catch(() => {});
    }
    r.played_s = (now() - t1) / 1000;
  } catch (e) {
    r.error = String(e.message).split("\n")[0];
  }
  const v = page.video();
  await context.close();
  if (v) {
    const p = await v.path();
    renameSync(p, join(dir, "journey.webm"));
    r.video = "journey/journey.webm";
  }
  rep.journey = r;
  console.log(`journey: ${r.error ? `FAILED ${r.error}` : `player ${r.player_s.toFixed(1)} s, both levels ready ${r.ready_s.toFixed(1)} s`}`);
}

const report = { schema: "sse.grand-zoom-timing/1", at: new Date().toISOString(), base, levels: LEVELS, styles, phone, cpu_rate: cpuRate, machine: { cpu: cpus()[0]?.model, cores: cpus().length, memory_gb: Math.round(totalmem() / 2 ** 30) }, launch_args: launch.args ?? [], gpu: null, runs: [] };
mkdirSync(out, { recursive: true });
const browser = await chromium.launch(launch);
try {
  for (const style of styles) {
    const dir = join(out, style);
    mkdirSync(dir, { recursive: true });
    const context = await browser.newContext({ viewport: VIEW, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : {}), recordVideo: { dir, size: VIDEO } });
    await context.addInitScript(clockScript(at(LADDER_DATE)));
    if (phone) await context.addInitScript(() => Object.defineProperty(navigator, "gpu", { value: undefined, configurable: true }));
    const v0 = now();
    const page = await context.newPage();
    if (cpuRate > 1) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: cpuRate });
    const workers = [];
    page.on("worker", (w) => workers.push(w));
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message.split("\n")[0]));
    let bytes = 0;
    page.on("response", (r) => r.body().then((b) => (bytes += b.length)).catch(() => {}));
    const run = { style, start: {}, cold: [], warm: [], errors };
    const tl = [{ t: 0, kind: "start" }];
    try {
      await openSolTimed(page, run.start);
      run.start.downloaded_mb = Math.round((bytes / 2 ** 20) * 10) / 10;
      tl.push({ t: (now() - v0) / 1000, kind: "sol-open" });
      if (!report.gpu) report.gpu = await gpuOf(page);
      run.backend = await page.evaluate(() => document.querySelector("[data-backend]")?.getAttribute("data-backend") ?? null).catch(() => null);
      const sys = await page.evaluate(() => document.querySelector("[data-body]")?.getAttribute("data-body")?.split("/").slice(0, 2).join("/") ?? "");
      const ask = (req) => kernelAsk(workers, req);
      const ctx = { sys, page, base, ask, goTo: (h) => goTo(page, h) };
      console.log(`${style}: app ${run.start.app_ready_s.toFixed(1)} s, Solar System open ${run.start.cold_to_sol_s.toFixed(1)} s from cold`);
      const tw = now();
      run.cold = await walk(page, ctx, style, tl, v0, "cold");
      run.cold_walk_s = Math.round((now() - tw) / 100) / 10;
      run.cold_build_s = Math.round(run.cold.reduce((s, r) => s + (r.build_s ?? 0), 0) * 10) / 10;
      if (!flag("--no-warm")) {
        const tw2 = now();
        run.warm = await walk(page, ctx, style, tl, v0, "warm");
        run.warm_walk_s = Math.round((now() - tw2) / 100) / 10;
        run.warm_build_s = Math.round(run.warm.reduce((s, r) => s + (r.build_s ?? 0), 0) * 10) / 10;
      }
    } catch (e) {
      run.error = String(e.message).split("\n")[0];
      console.log(`${style}: FAILED ${run.error}`);
    }
    const video = page.video();
    await context.close();
    if (video) {
      renameSync(await video.path(), join(dir, "walk.webm"));
      run.video = `${style}/walk.webm`;
    }
    writeFileSync(join(dir, "timeline.json"), JSON.stringify(tl, null, 1));
    if (hasFfmpeg && video) {
      run.joins = findJoins(join(dir, "walk.webm"), tl, dir);
      writeFileSync(join(dir, "joins.json"), JSON.stringify(run.joins, null, 1));
      spawnSync("ffmpeg", ["-v", "error", "-y", "-i", join(dir, "walk.webm"), "-vf", `setpts=PTS/4,scale=${phone ? 240 : 640}:-2`, "-an", "-c:v", "libx264", "-crf", "30", "-preset", "veryfast", "-pix_fmt", "yuv420p", join(dir, "overview.mp4")]);
      run.overview = `${style}/overview.mp4`;
    }
    report.runs.push(run);
    writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 1));
  }
  if (!flag("--no-journey")) await journeyRun(browser, join(out, "journey"), report);
} finally {
  writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 1));
  await sheet(browser).catch((e) => console.log(`no sheet: ${e.message}`));
  await browser.close();
  server?.kill();
}
console.log(`done: ${join(out, "sheet.png")}`);

/** One kernel request inside the page's own kernel worker (as ladder.mjs). */
async function kernelAsk(workers, req) {
  const w = [...workers].reverse().find((x) => /kernel/.test(x.url())) ?? workers.at(-1);
  if (!w) throw new Error("no kernel worker on the page");
  const text = await w.evaluate(async (r) => {
    const id = 2e9 + Math.floor(Math.random() * 1e6);
    const was = globalThis.postMessage;
    const got = new Promise((res) => {
      globalThis.postMessage = (m, ...rest) => (m && m.id === id ? res(m.response) : was.call(globalThis, m, ...rest));
    });
    globalThis.dispatchEvent(new MessageEvent("message", { data: { kind: "call", id, request: JSON.stringify(r) } }));
    try {
      return await Promise.race([got, new Promise((res) => setTimeout(() => res('{"type":"error","message":"no answer in 3 minutes"}'), 180000))]);
    } finally {
      globalThis.postMessage = was;
    }
  }, req);
  return JSON.parse(text);
}

/** The contact sheet: timings per style and level, then each join's three frames. */
async function sheet(b) {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const head = `<tr><th>Level</th>${report.runs.map((r) => `<th>${esc(r.style)} cold</th>${r.warm?.length ? `<th>${esc(r.style)} again</th>` : ""}`).join("")}</tr>`;
  const cell = (x) => (x ? `${x.error ? `<b>failed</b> ${esc(x.error)}` : `${x.build_s} s${x.timed_out ? " <b>timed out</b>" : ""}`}${x.style_state && x.style_state !== "shown" ? `<div>${esc(x.style_state)}</div>` : ""}` : "");
  const rows = LEVELS.map((id) => `<tr><th>${esc(RUNGS.find((r) => r.id === id)?.title ?? id)}</th>${report.runs.map((r) => `<td>${cell(r.cold.find((x) => x.level === id))}</td>${r.warm?.length ? `<td>${cell(r.warm.find((x) => x.level === id))}</td>` : ""}`).join("")}</tr>`).join("");
  const starts = report.runs.map((r) => `<tr><th>${esc(r.style)}</th><td>app ${r.start.app_ready_s?.toFixed(1)} s</td><td>Solar System ${r.start.cold_to_sol_s?.toFixed(1)} s</td><td>walk down cold ${r.cold_walk_s ?? "?"} s (levels building ${r.cold_build_s ?? "?"} s)</td><td>again ${r.warm_walk_s ?? "-"} s (${r.warm_build_s ?? "-"} s)</td><td>${r.start.downloaded_mb ?? "?"} MB downloaded</td></tr>`).join("");
  const joins = report.runs
    .map((r) => `<h2>${esc(r.style)}: joins</h2>` + (r.joins ?? []).filter((j) => j.pass === "cold").map((j) => `<div class="j"><p><b>${esc(j.from)} → ${esc(j.to)}</b> at ${j.video_t} s: waited ${j.wait_s} s, blank ${j.blank_s} s, biggest jump ${j.biggest_jump}, brightness ${j.brightness_before} → ${j.brightness_after}${j.failed ? " <b>failed</b>" : ""}</p>${j.frames.map((f) => `<img src="${esc(`${r.style}/${f}`)}">`).join("")}</div>`).join(""))
    .join("");
  const html = `<!doctype html><meta charset="utf-8"><style>body{font:13px system-ui;background:#111;color:#ddd;margin:16px}table{border-collapse:collapse;margin-bottom:12px}th,td{border:1px solid #333;padding:4px 8px;text-align:left;vertical-align:top}div{color:#999;font-size:11px}.j img{width:300px;margin-right:4px}.j p{margin:10px 0 4px}</style>
<h1>Grand zoom timing · ${esc(report.at)}</h1><p>${esc(report.gpu?.webgl)} · WebGPU ${esc(report.gpu?.webgpu)} · ${esc(report.machine.cpu)} ×${report.machine.cores}${phone ? ` · <b>phone stand-in</b> (390×844, no WebGPU, page CPU ${cpuRate}× slower)` : ""}</p>
<table>${starts}</table><table>${head}${rows}</table>${report.journey ? `<p>Journey player (web to galaxies nearby, film): ${report.journey.error ? esc(report.journey.error) : `both levels ready ${report.journey.ready_s?.toFixed(1)} s after opening`}</p>` : ""}${joins}`;
  writeFileSync(join(out, "sheet.html"), html);
  const c = await b.newContext({ viewport: { width: 1300, height: 900 } });
  const p = await c.newPage();
  await p.goto(pathToFileURL(join(out, "sheet.html")).href);
  await p.screenshot({ path: join(out, "sheet.png"), fullPage: true });
  await c.close();
}
