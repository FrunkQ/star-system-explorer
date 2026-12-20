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
//        [--levels id,id] [--no-journey] [--no-warm] [--no-live] [--zoom-ms 3000]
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
import { RUNGS, LADDER_DATE } from "./ladder-rungs.mjs";
import { BUSY_WORDS, drawn, kernelAsk, mainPictureBox, pictureDiff } from "../../tests/ui/nav.mjs";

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
 * ladder-rungs.mjs). "descent" is the GM's zoom on down from System True onto Earth's ground (PR 1060); it is drawn
 * in True whatever the style, and its hand-over into Land is marked on the timeline and gets a join of its own. */
const LEVELS = list("--levels", "cosmic-web,galaxies-nearby,galaxy,local-stars,system,descent,earth,moon,cave-mouth,cave-inside");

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

// Words a view shows while it is still working something out (nav.mjs's, plus the journey's and Land's).
const BUSY = new RegExp(`${BUSY_WORDS.source}|Getting ready|Landing|Coming down`);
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

async function styleGroup(page) {
  const scope = page.locator(CONTROLS).first();
  let g = scope.getByRole("group", { name: "View style", exact: true });
  if (!(await g.isVisible().catch(() => false)) && (await scope.locator("[data-view-more]").count().catch(() => 0))) {
    await scope.locator("[data-view-more]").click().catch(() => {});
    g = scope.getByRole("group", { name: "View style", exact: true });
  }
  if (await g.count().catch(() => 0)) return g;
  // The one frame (UF1): the style is a value chip under the picture; pressing it opens its options in a tray.
  const chip = page.locator('[data-frame-chips] [data-frame-chip="View style"]').first();
  if (await chip.count().catch(() => 0)) {
    await chip.click({ timeout: 5000 }).catch(() => {});
    g = page.locator("[data-chip-tray] [data-view-controls]").getByRole("group", { name: "View style", exact: true });
    await g.waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
    return (await g.count().catch(() => 0)) ? g : null;
  }
  return null;
}

/** Press the style on this level if offered; says what happened. */
async function useStyle(page, style) {
  const g = await styleGroup(page);
  if (!g) return "no style choice";
  // The button's name grows once shown ("Wireframe · Vector", wire-look.ts), so match its start.
  const b = g.getByRole("button", { name: new RegExp(`^${style}(\\b|$)`) }).first();
  if (!(await b.count().catch(() => 0))) return "not offered";
  if (await b.isDisabled({ timeout: 2000 }).catch(() => false)) return `greyed: ${(await b.getAttribute("title")) ?? ""}`;
  if ((await b.getAttribute("aria-pressed")) !== "true") await b.click({ timeout: 5000 }).catch(() => {});
  // A chip's tray left open would sit over the picture: close it as a person would.
  if (await page.locator("[data-chip-tray]").isVisible().catch(() => false)) await page.keyboard.press("Escape");
  return "shown";
}

/** The wheel over the view's canvas for `ms`, a little at a time, so the video zooms in. */
async function zoomIn(page, ms) {
  const box = await mainPictureBox(page);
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
  // Set the link, then wait only until the screen has changed (its heading differs, or it says it is working), so the
  // old screen's picture is never taken for the new one's. Waiting for the address bar to read back the link instead
  // cost up to 30 s where the app rewrites it.
  const was = await page.evaluate(() => document.querySelector("h1")?.textContent?.trim() ?? "");
  await page.evaluate((h) => (location.hash = h), hash);
  await page
    .waitForFunction(([w, src]) => (document.querySelector("h1")?.textContent?.trim() ?? "") !== w || new RegExp(src).test(document.body?.innerText ?? ""), [was, BUSY.source], { timeout: 10000, polling: 100 })
    .catch(() => {});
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
    ctx.mark = (kind) => tl.push({ t: (now() - v0) / 1000, kind, level: id, pass });
    tl.push({ t: (t0 - v0) / 1000, kind: "level", level: id, pass });
    try {
      row.how = await goTo(page, rung.hash(ctx));
      // Three real screenshots in the hand-over (page.screenshot composites the page as a person sees it), to tell a
      // join that is on screen from one the video recorder makes (it pads a part-size frame with grey while a screen
      // mounts). Kept beside the join frames.
      if (!flag("--no-live")) {
        // Counted in the build time, as the view builds on meanwhile: a level drawn in under a second reads as about one.
        const tLive = now();
        const dir = join(out, style, "joins");
        mkdirSync(dir, { recursive: true });
        for (let k = 0; k < 3; k++) {
          await page.screenshot({ path: join(dir, `${pass}-${id}-live-${k}.png`), scale: "css", timeout: 5000 }).catch(() => {});
          await page.waitForTimeout(250);
        }
        row.live_s = Math.round(((now() - tLive) / 1000) * 10) / 10;
      }
      // The same session's worker after a reload: the kernel asks in prepare use the newest one.
      // A level's own steps (Land's landing, walking to a cave): timed apart, as some of it is the script driving.
      const tp = now();
      if (rung.prepare) await rung.prepare(page, ctx, row);
      if (rung.prepare) row.prepare_s = Math.round(((now() - tp) / 1000) * 10) / 10;
      row.style_state = await useStyle(page, style);
      const seen = await drawn(page, rung.waitMs ?? 240000, BUSY);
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
    console.log(`  ${pass} ${style} ${id}: ${row.error ? `FAILED ${row.error}` : `${row.build_s} s${row.timed_out ? " (timed out)" : ""}, style ${row.style_state}`}${row.note ? ` [${row.note}]` : ""}${row.down_handover_s ? ` [zoom down: hand-over ${row.down_handover_s} s, arrived ${row.down_arrived_s} s, waited on ground ${row.down_ground_wait_s} s, ${row.down_presses} presses]` : ""}`);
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
  // The descent's hand-over into Land: the two seconds round it, as a join of its own.
  for (const h of ev.filter((e) => e.kind === "handover")) {
    const a = Math.max(0, Math.floor((h.t - 2) * fps));
    const b = Math.min(frames.length - 1, Math.ceil((h.t + 2) * fps));
    let worst = { d: 0, k: a };
    let blank = 0;
    for (let k = a + 1; k <= b; k++) {
      if (mean(frames[k] ?? [0]) < 0.03) blank++;
      const d = pictureDiff(frames[k], frames[k - 1]);
      if (d > worst.d) worst = { d, k };
    }
    const name = `${h.pass}-handover-${h.level}`;
    frameAt(video, h.t - 1, join(dir, "joins", `${name}-a-before.png`));
    frameAt(video, worst.k / fps, join(dir, "joins", `${name}-b-worst.png`));
    frameAt(video, h.t + 1.5, join(dir, "joins", `${name}-c-after.png`));
    joins.push({
      pass: h.pass, from: `${h.level} (System True)`, to: `${h.level} (Land)`, video_t: Math.round(h.t * 10) / 10, wait_s: 0,
      blank_s: Math.round((blank / fps) * 10) / 10, biggest_jump: Math.round(worst.d * 100) / 100, jump_at: Math.round((worst.k / fps) * 10) / 10,
      brightness_before: frames[a] ? Math.round(mean(frames[a]) * 100) / 100 : null, brightness_after: frames[b] ? Math.round(mean(frames[b]) * 100) / 100 : null,
      failed: false, frames: ["a-before", "b-worst", "c-after"].map((s) => `joins/${name}-${s}.png`),
    });
  }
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
        const d = pictureDiff(frames[k], frames[k - 1]);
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
