#!/usr/bin/env node
// The visual highlights trailer (thread "Make a trailer of visual highlights", 9 Dec 2026): films every shot in
// highlights-shots.mjs, puts a few plain words on each, and cuts them into one film. Every shot opens by a place link
// and films itself, so the whole trailer re-films after a render change with one command. A record for people, never
// a test gate. Not part of CI or scripts/check.sh.
//
//   npm run build
//   node scripts/trailer/highlights.mjs --out DIR [--only id,id] [--base URL] [--fps 30] [--scale 2]
//        [--gpu --channel chrome]   real GPU (AC-ProArt: GPU_ARGS picks the RTX 4070); True wants it
//        [--no-optional]            leave out the shots marked optional
//        [--no-captions]            clean plates (the words still go to trailer.srt)
//        [--cut-only]               cut DIR/clips/*.mp4 again without filming (after changing words or order)
//
// How each shot is filmed:
// - "picture" shots (most): the view's own picture fills the screen. Everything but the picture is hidden, the one
//   picture time is held (CLK4, `ssePictureTime`), and each frame is a camera move, one exact step of 1000/fps ms and
//   a screenshot of the picture, so the film is smooth whatever the machine's speed.
// - "window" shots: the whole window in real time (Chromium's screencast, as capture.mjs), with director.mjs's soft
//   pointer, for the shots that show the interface.
// - "live" shots: the picture in real time, keeping only frames where no ground level is still being laid (the
//   descent waits on the ground being built; the waits are cut out, not shown).
// Then each clip is fitted to the film's frame (black round a picture that is not 16:9, which is space), gets its
// words as a card faded in and out (drawn by the page in the app's own type, laid over by ffmpeg), and the clips are
// joined with short fades through black, ending on the end card.
//
// Writes, under DIR: clips/<id>.mp4 (each shot, no words), clips/<id>.json (what was filmed, frames, errors),
// cards/<id>.png (the words), trailer.mp4 (1920x1080, H.264), trailer.srt (the words as subtitles), report.json and
// sheet.png (a frame of every shot). Needs ffmpeg on PATH. Films go to project files
// sse4/handover-screens/TRAILER-screens/, never the repo.
import { spawn, execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { GPU_ARGS, clockScript, at, openSol } from "./match-frame.mjs";
import { LADDER_DATE } from "./ladder-rungs.mjs";
import { director } from "./director.mjs";
import * as nav from "../../tests/ui/nav.mjs";
import { SHOTS, END_CARD, play } from "./highlights-shots.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const argv = process.argv.slice(2);
const arg = (k, d) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : d;
};
const flag = (k) => argv.includes(k);
const out = resolve(arg("--out", "highlights-out"));
const only = (arg("--only", "") || "").split(",").filter(Boolean);
const fps = Number(arg("--fps", "30"));
const scale = Number(arg("--scale", "2"));
const W = 1920;
const H = 1080;
const FADE = 0.35;
const VIEW = { width: 1600, height: 1000 };

if (spawnSync("ffmpeg", ["-version"], { stdio: "ignore" }).status !== 0) throw new Error("ffmpeg is needed on PATH (Windows: winget install Gyan.FFmpeg)");
const ff = (args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: ["ignore", "inherit", "inherit"] });

let base = arg("--base", "");
let server = null;
if (!base) {
  if (!existsSync("packages/shell/dist/index.html")) throw new Error("no packages/shell/dist: build first (npm run build), or pass --base");
  const port = 9700 + Math.floor(Math.random() * 90);
  base = `http://localhost:${port}/`;
  server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 500));
}

// --query a=b: a debug query before the # on every link (e.g. cavedebug=flat,paint for a debug-only branch build).
const query = arg("--query", "");
if (query) base = `${base}${query.startsWith("?") ? "" : "?"}${query}`;

// A spare shot (the separate web, galaxies and galaxy, kept for when the Grand Zoom cannot run) films only when named.
const shots = SHOTS.filter((s) => (only.length ? only.includes(s.id) : !s.spare) && !(flag("--no-optional") && s.optional));
mkdirSync(join(out, "clips"), { recursive: true });
mkdirSync(join(out, "cards"), { recursive: true });

const launch = { headless: !flag("--headed"), ...(arg("--channel") ? { channel: arg("--channel") } : {}), args: flag("--gpu") ? GPU_ARGS : [] };
const browser = await chromium.launch(launch);
const report = { schema: "sse.trailer-highlights/1", at: new Date().toISOString(), base, fps, scale, launch_args: launch.args, gpu: null, shots: [] };

/** The view's own picture, marked so that everything else can be hidden; its box in the window. */
async function markPicture(page) {
  const box = await nav.mainPictureBox(page);
  if (!box) return null;
  await page.evaluate(({ x, y, width, height }) => {
    let best = null;
    for (const c of document.querySelectorAll("canvas, svg")) {
      const q = c.getBoundingClientRect();
      if (Math.abs(Math.max(0, q.x) - x) < 2 && Math.abs(Math.max(0, q.y) - y) < 2 && q.width >= width - 2 && q.height >= height - 2) best = c;
    }
    best?.setAttribute("data-trailer-picture", "");
  }, box);
  return box;
}
// Only the largest canvas (marked afresh as views change, see liveMark) and what holds it; a panel with its own small
// canvas (the side globe) is see-through too.
const LIVE_CLEAN = `html,body{background:#000 !important} body *:not(:has([data-trailer-live])):not([data-trailer-live]){opacity:0 !important} body *{cursor:none !important}`;
const liveMark = () => {
  const mark = () => {
    let best = null;
    let area = 0;
    for (const c of document.querySelectorAll("canvas")) {
      const q = c.getBoundingClientRect();
      if (q.width * q.height > area) ((area = q.width * q.height), (best = c));
    }
    for (const c of document.querySelectorAll("[data-trailer-live]")) if (c !== best) c.removeAttribute("data-trailer-live");
    best?.setAttribute("data-trailer-live", "");
  };
  mark();
  globalThis.__trailerLive = setInterval(mark, 30);
};
/** Hide all but the marked picture, on black: the picture fills the film with nothing laid over it. */
const ALONE = `html,body{background:#000 !important} body *{visibility:hidden !important; cursor:none !important}
  [data-trailer-picture],[data-trailer-picture] *{visibility:visible !important}`;

/** Wait until the view has drawn and stopped filling in (nav.mjs's test), then the shot's own settle time. */
async function settle(page, s) {
  await nav.drawn(page, s.waitMs ?? 120000);
  await page.waitForTimeout(s.settleMs ?? 2500);
}

async function pressView(page, group, name) {
  if (!name) return;
  await nav.view(page, group, name).catch(() => {});
}

/** A fresh page with the device clock pinned and the Solar System open (place links carry its address). */
async function freshPage(s) {
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: s.frame === "window" ? 1 : scale });
  // A shot may name its own moment (`date`), for light that only happens then: Earth lit from the Moon wants a new Moon.
  await context.addInitScript(clockScript(at(s.date ?? LADDER_DATE)));
  const page = await context.newPage();
  const workers = [];
  page.on("worker", (w) => workers.push(w));
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.split("\n")[0]));
  // Most shots look round the Solar System; a `start` shot stays in the campaign the site opens with (Kestrel, a
  // made-up system), the real use: worlds nobody has seen.
  if (s.start) {
    await page.goto(`${base}#chart`);
    await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  } else await openSol(page, base);
  if (!report.gpu)
    report.gpu = await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "unknown";
    });
  const sys = await page.evaluate(() => document.querySelector("[aria-roledescription='3D chart'] [data-body], [data-body]")?.getAttribute("data-body")?.split("/").slice(0, 2).join("/") ?? "");
  const ctx = { sys, page, base, nav, ask: (req) => nav.kernelAsk(workers, req), goTo: (h) => goLink(page, h) };
  return { context, page, errors, ctx };
}

/** Open a place link: a landing link as a fresh page load (Land does not follow a new site link once open). */
async function goLink(page, hash) {
  if (/~surface/.test(hash)) {
    await page.goto("about:blank");
    await page.goto(`${base}${hash}`);
  } else {
    await page.evaluate((h) => (location.hash = h), hash);
    await page.waitForTimeout(800);
  }
}

/** Open the shot's place link (a landing link as a fresh page load, as ladder.mjs does), its style and framing. */
/** --probe: after each step of setting a shot up, the window and the view's state, to see which step changes the view. */
const PROBE = flag("--probe");
async function probe(page, s, step) {
  if (!PROBE) return;
  const dir = join(out, "probe", s.id);
  mkdirSync(dir, { recursive: true });
  const n = readdirSync(dir).filter((f) => f.endsWith(".png")).length;
  const name = `${String(n).padStart(2, "0")}-${step.replace(/[^a-z0-9]+/gi, "-")}`;
  await page.screenshot({ path: join(dir, `${name}.png`) }).catch(() => {});
  const state = await page
    .evaluate(() => {
      const pick = (el) => (el ? Object.fromEntries([...el.attributes].filter((a) => a.name.startsWith("data-")).map((a) => [a.name, a.value.slice(0, 200)])) : null);
      const pressed = [...document.querySelectorAll("[data-view-controls] [aria-pressed='true'], [data-camera-bar] [aria-pressed='true']")].map((b) => b.textContent.trim()).slice(0, 20);
      return { hash: location.hash, chart: pick(document.querySelector("[aria-roledescription='3D chart']")), surface: pick(document.querySelector("[data-surface]")), pressed };
    })
    .catch((e) => ({ error: String(e) }));
  writeFileSync(join(dir, `${name}.json`), JSON.stringify({ step, at: new Date().toISOString(), ...state }, null, 1));
}

async function openShot(page, s, ctx, rec) {
  const hash = s.hash?.(ctx) ?? "";
  if (hash) await goLink(page, hash);
  await probe(page, s, "link");
  if (s.prepare) await s.prepare(page, ctx, rec);
  await probe(page, s, "prepared");
  // Picture shots are True unless they say; a window shot keeps the screen's own style unless it names one.
  await pressView(page, "View style", s.style ?? (s.frame === "window" ? null : "True"));
  await probe(page, s, "style");
  await pressView(page, "Seen from", s.seen);
  await probe(page, s, "seen");
  await pressView(page, "HUD", s.hud ?? "Off");
  // HUD and Band can sit behind the "Show" chip; close it again if pressing them left it open over the view.
  const chip = page.locator('[data-view-more][aria-expanded="true"]').first();
  if (await chip.count().catch(() => 0)) await chip.click({ timeout: 3000 }).catch(() => {});
  await probe(page, s, "hud");
  // A shot's last touch once the view is set (pressing the view's buttons can undo what prepare did).
  if (s.ready) await s.ready(page, ctx);
  if (s.frame !== "window" && s.frame !== "live") await settle(page, s);
  await probe(page, s, "settled");
}

/** A picture shot: held picture time, one move, one step and one screenshot per frame. */
async function filmPicture(page, s, dir) {
  if (s.film) return filmScripted(page, s, dir);
  const box = await markPicture(page);
  if (!box) throw new Error("no picture on screen");
  if (s.play) await play(page);
  // A view drawn in more than one layer (Sizes draws its worlds apart from its canvas) keeps its page round the picture.
  if (!s.keepLayers) await page.addStyleTag({ content: ALONE });
  await probe(page, s, "alone");
  const n = Math.round(s.secs * fps) + Math.round(2 * FADE * fps);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const drag = s.move?.drag;
  const wheel = s.move?.wheel ?? 0;
  await page.mouse.move(cx, cy);
  if (drag) await page.mouse.down();
  await page.evaluate(() => globalThis.ssePictureTime?.hold());
  for (let i = 0; i < n; i++) {
    if (drag) await page.mouse.move(cx + (drag[0] * (i + 1)) / n, cy + (drag[1] * (i + 1)) / n);
    if (wheel) await page.mouse.wheel(0, wheel / n);
    await page.evaluate((ms) => globalThis.ssePictureTime?.step(ms), 1000 / fps);
    await page.screenshot({ path: join(dir, `f${String(i).padStart(6, "0")}.jpg`), clip: box, type: "jpeg", quality: 94, animations: "allow", caret: "hide" });
  }
  if (drag) await page.mouse.up();
  await probe(page, s, "filmed");
  await page.evaluate(() => globalThis.ssePictureTime?.release());
  ff(["-framerate", String(fps), "-i", join(dir, "f%06d.jpg"), ...encode(), join(out, "clips", `${s.id}.mp4`)]);
  return n;
}

/** A scripted picture shot (the Grand Zoom): held picture time like any picture shot, but the shot's own film()
 * decides when to press and how long to rest, through `f.hold(secs)`, `f.until(test, maxSecs)` (frames until the test
 * passes), `f.beat(words)` (new words on screen from this frame) and `f.alone()` (from here, the view's picture only).
 * Its length is however long it filmed; its words and their times go in clips/<id>.json for the cut. */
async function filmScripted(page, s, dir) {
  let box = { x: 0, y: 0, width: VIEW.width, height: VIEW.height };
  const shotCss = s.css ? await page.addStyleTag({ content: s.css }) : null;
  await page.mouse.move(VIEW.width - 2, VIEW.height - 2);
  await page.evaluate(() => globalThis.ssePictureTime?.hold());
  let i = 0;
  const beats = [];
  const shoot = async () => {
    await page.evaluate((ms) => globalThis.ssePictureTime?.step(ms), 1000 / fps);
    await page.screenshot({ path: join(dir, `f${String(i).padStart(6, "0")}.jpg`), clip: box, type: "jpeg", quality: 94, animations: "allow", caret: "hide" });
    i++;
  };
  const f = {
    page,
    hold: async (secs) => {
      for (let k = 0; k < Math.round(secs * fps); k++) await shoot();
    },
    until: async (test, maxSecs = 60) => {
      for (let k = 0; k < maxSecs * fps; k++) {
        if (await test().catch(() => false)) return true;
        await shoot();
      }
      return false;
    },
    beat: (words) => beats.push({ words, at: i / fps }),
    // The last frame taken may already show what the shot stops before (a touchdown): leave it out.
    dropLast: () => {
      if (i > 0) rmSync(join(dir, `f${String(--i).padStart(6, "0")}.jpg`), { force: true });
    },
    // From here the view's picture alone; called before the first frame, the film is that picture's box (later, the
    // window stays the frame, since every frame of a clip is one size).
    // The shot's own css goes first: it hides the page, and a hidden canvas is never found as the picture (the Grand
    // Zoom went black at its hand-over to the system). The new view may take a moment to draw: keep filming meanwhile.
    alone: async () => {
      await shotCss?.evaluate((el) => el.remove()).catch(() => {});
      let marked = null;
      for (let k = 0; k < 5 * fps && !(marked = await markPicture(page)); k++) await shoot();
      if (!marked) return;
      await page.addStyleTag({ content: ALONE });
      if (!i) box = marked;
    },
  };
  try {
    await s.film(f);
  } finally {
    await page.evaluate(() => globalThis.ssePictureTime?.release());
  }
  if (!i) throw new Error("no frames");
  ff(["-framerate", String(fps), "-i", join(dir, "f%06d.jpg"), ...encode(), join(out, "clips", `${s.id}.mp4`)]);
  s.beats = beats;
  return { frames: i, beats };
}

/** A window or live shot: Chromium's screencast in real time while the shot's own run() works the camera. In "live"
 * the picture alone is kept, and frames where a level is still being laid are dropped. */
async function filmLive(page, s, ctx, dir) {
  const live = s.frame === "live";
  const d = director(page, { captions: false });
  if (!live) await d.ready();
  await page.waitForTimeout(400);
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  let busy = false;
  const poll = live
    ? setInterval(async () => {
        busy = await page
          .evaluate(() => {
            const c = document.querySelector(".chart");
            const a = c?.getAttribute("data-stack-live");
            return !!a && a !== c.getAttribute("data-stack-laid");
          })
          .catch(() => false);
      }, 100)
    : null;
  cdp.on("Page.screencastFrame", async (f) => {
    if (!busy) {
      const file = join(dir, `s${String(frames.length).padStart(6, "0")}.jpg`);
      frames.push({ file, t: f.metadata.timestamp });
      writeFileSync(file, Buffer.from(f.data, "base64"));
    }
    await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  // A live shot is the view's picture alone: everything laid over it (camera bar, panels, tooltips) goes see-through but
  // stays pressable, since the shot's own camera work presses the view's buttons as it films.
  if (live) {
    await page.evaluate(liveMark);
    await page.addStyleTag({ content: LIVE_CLEAN });
  }
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: VIEW.width * 2, maxHeight: VIEW.height * 2, everyNthFrame: 1 });
  d.rolling();
  let failure = null;
  try {
    await s.run(page, d, ctx);
    await page.waitForTimeout(live ? 3000 : 600);
  } catch (e) {
    failure = e.message.split("\n")[0];
  }
  if (poll) clearInterval(poll);
  await cdp.send("Page.stopScreencast").catch(() => {});
  if (!frames.length) throw new Error(failure ?? "no frames");
  // Each kept frame lasts until the next kept one, capped so a cut-out wait leaves no frozen frame.
  // A window shot's screencast sends a frame only when something changes, so a frame lasts until the next (to the end of
  // filming for the last); in a live shot the cap cuts out the waits.
  const tEnd = Date.now() / 1000;
  const list = frames.map((f, i) => {
    const next = frames[i + 1]?.t ?? (live ? f.t + 1 / fps : Math.max(tEnd, f.t + 1 / fps));
    return `file '${f.file.replace(/\\/g, "/")}'\nduration ${(live ? Math.min(0.1, Math.max(0.001, next - f.t)) : Math.max(0.001, next - f.t)).toFixed(4)}`;
  });
  list.push(`file '${frames.at(-1).file.replace(/\\/g, "/")}'`);
  writeFileSync(join(dir, "list.txt"), list.join("\n"));
  // A live shot keeps only the picture: crop the screencast to the view's box (screencast pixels are window pixels times its scale).
  // Taken as shares of the window, so it fits whatever size the screencast frames came in.
  let crop = "";
  if (live) {
    const box = await nav.mainPictureBox(page);
    const f = (x) => x.toFixed(5);
    if (box) crop = `crop=iw*${f(box.width / VIEW.width)}:ih*${f(box.height / VIEW.height)}:iw*${f(box.x / VIEW.width)}:ih*${f(box.y / VIEW.height)},`;
  }
  const want = s.secs + 2 * FADE;
  const raw = join(dir, "raw.mp4");
  ff(["-f", "concat", "-safe", "0", "-i", join(dir, "list.txt"), "-vf", `${crop}fps=${fps}`, "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", raw]);
  // Fit the real-time take to the shot's screen time (a long descent plays faster, never slower than real time).
  const took = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", raw]).toString()) || want;
  const speed = Math.max(1, took / want);
  // A take shorter than the screen time holds its last frame.
  ff(["-i", raw, "-t", String(want), ...encode(`setpts=PTS/${speed.toFixed(4)},tpad=stop_mode=clone:stop_duration=${want},`), join(out, "clips", `${s.id}.mp4`)]);
  if (failure) throw new Error(failure);
  return frames.length;
}

/** H.264 at the film's frame, the picture fitted inside it on black. */
function encode(pre = "") {
  return ["-vf", `${pre}scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:black,fps=${fps},format=yuv420p`, "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-r", String(fps)];
}

/** The words of every shot as transparent cards, drawn by the page in the app's own type (its fonts already loaded). */
async function drawCards(list) {
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  const page = await context.newPage();
  await page.goto(base);
  await page.waitForLoadState("networkidle").catch(() => {});
  for (const c of list) {
    await page.evaluate(
      ({ title, line, end }) => {
        document.body.innerHTML = "";
        document.documentElement.style.background = "transparent";
        document.body.style.cssText = "margin:0;background:transparent";
        const el = document.createElement("div");
        el.id = "card";
        el.style.cssText = end
          ? "position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#f3efe6;text-align:center"
          : "position:fixed;left:96px;bottom:92px;max-width:1100px;color:#f3efe6;text-shadow:0 2px 18px rgba(0,0,0,.85),0 0 3px rgba(0,0,0,.9)";
        el.innerHTML = `<div style="font-family:Newsreader,serif;font-size:${end ? 84 : 54}px;line-height:1.15;font-weight:400"></div><div style="font-family:'IBM Plex Sans',sans-serif;font-size:${end ? 30 : 26}px;margin-top:14px;letter-spacing:.02em;opacity:.85"></div>`;
        el.children[0].textContent = title;
        el.children[1].textContent = line ?? "";
        document.body.appendChild(el);
      },
      c,
    );
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: c.file, omitBackground: true, clip: { x: 0, y: 0, width: W, height: H } });
  }
  await context.close();
}

/** Cut: each clip with its card faded in and out and a fade through black at its ends, then the end card. */
function cut(list) {
  const parts = [];
  const srt = [];
  let t = 0;
  const ts = (x) => {
    const ms = Math.round(x * 1000);
    const p = (n, w = 2) => String(n).padStart(w, "0");
    return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
  };
  // Shots that share their words (the two giants) keep one card across both: it fades in on the first, out on the last.
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const clip = join(out, "clips", `${s.id}.mp4`);
    if (!existsSync(clip)) continue;
    const probe = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", clip]).toString());
    const len = s.film && probe ? probe : s.secs + 2 * FADE;
    if (s.beats?.length) {
      // Each beat's words fade in a moment after it starts and out just before the next.
      const inputs = s.beats.flatMap((b) => ["-loop", "1", "-t", String(len), "-i", b.card]);
      let chain = "";
      let last = "[0:v]";
      s.beats.forEach((b, k) => {
        const a = Math.min(len - 1, b.at + 0.4);
        const z = Math.max(a + 0.5, (s.beats[k + 1]?.at ?? len) - 0.35) - 0.4;
        chain += `[${k + 1}:v]format=rgba,fade=t=in:st=${a.toFixed(2)}:d=0.4:alpha=1,fade=t=out:st=${z.toFixed(2)}:d=0.4:alpha=1[c${k}];${last}[c${k}]overlay=0:0:shortest=1[v${k}];`;
        last = `[v${k}]`;
        srt.push({ start: t + a, end: t + z + 0.4, words: b.words });
      });
      if (flag("--no-captions")) {
        chain = "[0:v]null[vN];";
        last = "[vN]";
      }
      const part = join(out, "clips", `${s.id}.cut.mp4`);
      ff(["-i", clip, ...inputs, "-filter_complex", `${chain}${last}fade=t=in:st=0:d=${FADE},fade=t=out:st=${(len - FADE).toFixed(2)}:d=${FADE}[o]`, "-map", "[o]", "-t", String(len), "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-r", String(fps), part]);
      parts.push(part);
      t += len;
      continue;
    }
    const sameBefore = list[i - 1]?.words === s.words;
    const sameAfter = list[i + 1]?.words === s.words;
    const part = join(out, "clips", `${s.id}.cut.mp4`);
    const cardIn = sameBefore ? 0 : 0.5;
    const cardOut = sameAfter ? len : len - 0.6;
    const words = flag("--no-captions")
      ? "[0:v]null[v]"
      : `[1:v]format=rgba,fade=t=in:st=${cardIn}:d=${sameBefore ? 0.01 : 0.45}:alpha=1,fade=t=out:st=${cardOut - (sameAfter ? 0.01 : 0.45)}:d=${sameAfter ? 0.01 : 0.45}:alpha=1[c];[0:v][c]overlay=0:0:shortest=1[v]`;
    ff(["-i", clip, "-loop", "1", "-t", String(len), "-i", s.card, "-filter_complex", `${words};[v]fade=t=in:st=0:d=${FADE},fade=t=out:st=${len - FADE}:d=${FADE}[o]`, "-map", "[o]", "-t", String(len), "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-r", String(fps), part]);
    parts.push(part);
    if (!sameBefore) srt.push({ start: t + cardIn, words: s.words });
    if (!sameAfter) srt.at(-1).end = t + cardOut;
    t += len;
  }
  // The end card on black.
  const endPart = join(out, "clips", "99-end.cut.mp4");
  ff(["-f", "lavfi", "-i", `color=black:s=${W}x${H}:r=${fps}:d=${END_CARD.secs}`, "-loop", "1", "-t", String(END_CARD.secs), "-i", join(out, "cards", "99-end.png"), "-filter_complex", `[1:v]format=rgba,fade=t=in:st=0.3:d=0.8:alpha=1[c];[0:v][c]overlay=0:0:shortest=1,fade=t=out:st=${END_CARD.secs - 0.6}:d=0.6[o]`, "-map", "[o]", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-r", String(fps), endPart]);
  parts.push(endPart);
  srt.push({ start: t + 0.3, end: t + END_CARD.secs, words: `${END_CARD.title}\n${END_CARD.line}` });
  writeFileSync(join(out, "parts.txt"), parts.map((p) => `file '${p.replace(/\\/g, "/")}'`).join("\n"));
  ff(["-f", "concat", "-safe", "0", "-i", join(out, "parts.txt"), "-c", "copy", "-movflags", "+faststart", join(out, "trailer.mp4")]);
  writeFileSync(join(out, "trailer.srt"), srt.map((c, i) => `${i + 1}\n${ts(c.start)} --> ${ts(c.end ?? c.start + 3)}\n${c.words}\n`).join("\n"));
  for (const p of parts) rmSync(p, { force: true });
  rmSync(join(out, "parts.txt"), { force: true });
}

try {
  if (!flag("--cut-only")) {
    for (const s of shots) {
      const rec = { id: s.id, words: s.words, secs: s.secs, frame: s.frame ?? "picture" };
      const dir = join(out, "clips", `.frames-${s.id}`);
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      const t0 = Date.now();
      let fresh = null;
      try {
        fresh = await freshPage(s);
        await openShot(fresh.page, s, fresh.ctx, rec);
        const got = s.frame === "window" || s.frame === "live" ? await filmLive(fresh.page, s, fresh.ctx, dir) : await filmPicture(fresh.page, s, dir);
        if (typeof got === "object") Object.assign(rec, got);
        else rec.frames = got;
        rec.ok = true;
      } catch (e) {
        rec.ok = false;
        rec.error = String(e.message).split("\n")[0];
        await fresh?.page.screenshot({ path: join(out, "clips", `${s.id}-fail.png`) }).catch(() => {});
      }
      rec.page_errors = fresh?.errors ?? [];
      rec.wall_s = Math.round((Date.now() - t0) / 100) / 10;
      writeFileSync(join(out, "clips", `${s.id}.json`), JSON.stringify(rec, null, 2) + "\n");
      report.shots.push(rec);
      console.log(`${rec.ok ? "ok  " : "FAIL"} ${s.id}  ${rec.wall_s}s${rec.error ? "  " + rec.error : ""}`);
      await fresh?.context.close().catch(() => {});
      rmSync(dir, { recursive: true, force: true });
    }
  }
  // A scripted shot's words come in beats, read back from its clip record (so --cut-only cuts them too).
  for (const s of shots) {
    const j = join(out, "clips", `${s.id}.json`);
    if (s.film && existsSync(j)) s.beats = JSON.parse(readFileSync(j, "utf8")).beats ?? [];
  }
  const cards = shots.flatMap((s) =>
    s.beats?.length ? s.beats.map((b, k) => ({ title: b.words, line: "", file: join(out, "cards", `${s.id}-${k}.png`) })) : [{ title: s.words, line: "", file: join(out, "cards", `${s.id}.png`) }],
  );
  for (const s of shots) {
    s.card = join(out, "cards", `${s.id}.png`);
    if (s.beats?.length) s.beats.forEach((b, k) => (b.card = join(out, "cards", `${s.id}-${k}.png`)));
  }
  await drawCards([...cards, { title: END_CARD.title, line: END_CARD.line, end: true, file: join(out, "cards", "99-end.png") }]);
  cut(shots);
  // A frame from the middle of every clip, on one sheet.
  const mids = shots.filter((s) => existsSync(join(out, "clips", `${s.id}.mp4`)));
  for (const s of mids) {
    const clip = join(out, "clips", `${s.id}.mp4`);
    const len = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", clip]).toString()) || s.secs;
    ff(["-ss", String(len / 2), "-i", clip, "-frames:v", "1", "-vf", "scale=480:-2", join(out, "clips", `${s.id}.mid.png`)]);
  }
  if (mids.length === 1) ff(["-i", join(out, "clips", `${mids[0].id}.mid.png`), join(out, "sheet.png")]);
  else if (mids.length) {
    const inputs = mids.flatMap((s) => ["-i", join(out, "clips", `${s.id}.mid.png`)]);
    const layout = mids.map((_, i) => `${(i % 4) * 480}_${Math.floor(i / 4) * 270}`).join("|");
    ff([...inputs, "-filter_complex", `${mids.map((_, i) => `[${i}:v]`).join("")}xstack=inputs=${mids.length}:layout=${layout}:fill=black`, "-frames:v", "1", join(out, "sheet.png")]);
  }
} finally {
  report.finished = new Date().toISOString();
  writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2) + "\n");
  await browser.close();
  server?.kill();
}
if (report.shots.some((r) => !r.ok)) process.exitCode = 1;
