#!/usr/bin/env node
// The photoreal ladder shoot (L1, project file sse4/audits/photoreal-ladder-2026-12-06.md, with its addendum V3):
// one picture of every rung of the zoom ladder, cosmic web down to a cave and inside a giant, in every view style the
// rung offers (Chart, 3D, Wireframe, True), re-taken by one command after any render change so later picture work can
// be compared rung by rung. A record, not a gate: nothing here passes or fails a build (Alex, 2 Dec: picture
// judgements wait until more is in place). Not part of CI or scripts/check.sh.
//
//   node scripts/trailer/ladder.mjs --out DIR [--against DIR] [--only rung,rung] [--styles Chart,True] [--base URL]
//                                  [--poi | --poi-only] [--gpu --headed --channel chrome]
//
// Each rung is a place link (`#chart/...`, the same link a GM copies from the address bar), opened in one page where
// the Solar System is already open, so nothing is driven by hand and the link is the saved view. Rungs are in
// ladder-rungs.mjs. For each rung and style it writes `<rung>/<style>.png` (the whole window, so the view's own notes
// and greyed buttons are in the record) and `<rung>/<style>-view.png` (the view's own canvas), report.json (what each rung showed: drawn, not offered, greyed and why,
// failed and why, timings, page errors, the GPU the browser drew with) and sheet.png, the whole ladder on one page.
// With --against, each picture is compared with that run's 24 by 24 grey thumbnail of the view's own canvas (mean
// difference over 0.03 is "changed", the postcard shooter's bar; facts, not cloud for cloud).
//
// --poi adds the points of interest (ladder-rungs.mjs POI_WORLDS): region scans pick labelled features on a few worlds
// and each is shot from the ground and from the drone, into `poi/` with poi.json (world, place, feature id, kind, name,
// notable, size) and its own rows on the sheet. --poi-only shoots those alone.
//
// On AC-ProArt (Alex's PC): `--gpu --channel chrome` (GPU_ARGS ends with --force_high_performance_gpu, which picks the
// RTX 4070 over the iGPU; report.json's `gpu` says which one drew). Without --base it serves packages/shell/dist
// (`npm run build` or scripts/build-shell.sh first). Pictures go to project files sse4/handover-screens/L1-screens/,
// never the repo.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { GPU_ARGS, openSol, clockScript, at } from "./match-frame.mjs";
import { RUNGS, STYLES, LADDER_DATE, POI_SCAN, POI_WORLDS, poiStandOff, onTheGround, worldLink } from "./ladder-rungs.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const argv = process.argv.slice(2);
const arg = (k, d) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : d;
};
const flag = (k) => argv.includes(k);
const list = (k) => arg(k, "")?.split(",").filter(Boolean) ?? [];
const poiOnly = flag("--poi-only");
const withPoi = poiOnly || flag("--poi");
const only = poiOnly ? ["(none)"] : list("--only");
const styles = list("--styles").length ? list("--styles") : STYLES;
const out = resolve(arg("--out", "ladder-shots"));
const against = arg("--against") && existsSync(join(resolve(arg("--against")), "report.json")) ? JSON.parse(readFileSync(join(resolve(arg("--against")), "report.json"), "utf8")) : null;
if (arg("--against") && !against) console.log(`no report.json in ${arg("--against")}: nothing to compare with`);

let base = arg("--base", "");
let server = null;
if (!base) {
  if (!existsSync("packages/shell/dist/index.html")) throw new Error("no packages/shell/dist: build first (npm run build), or pass --base");
  const port = 9500 + Math.floor(Math.random() * 90);
  base = `http://localhost:${port}/`;
  server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 400));
}
const launch = { headless: !flag("--headed"), ...(arg("--channel") ? { channel: arg("--channel") } : {}) };
if (flag("--gpu")) launch.args = GPU_ARGS;

const VIEW = { width: 1400, height: 1000 };
const CONTROLS = ".viewbar [data-view-controls], [data-view-controls]";
// The words a view shows while it is still working something out; the shot waits until none shows (or the rung's
// time runs out, which the report says).
const BUSY = /Reading the galaxies|Reading surfaces|Focussing on|is being read|Drawing the|Working out|Loading|Baking/;

/** The browser's own word on what draws: the WebGL renderer string and the WebGPU adapter, where there is one. */
async function gpuOf(page) {
  return page.evaluate(async () => {
    const out = {};
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      out.webgl = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl ? gl.getParameter(gl.RENDERER) : "none";
    } catch (e) {
      out.webgl = `error: ${e.message}`;
    }
    try {
      const a = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
      out.webgpu = a ? [a.info?.vendor, a.info?.architecture, a.info?.description].filter(Boolean).join(" ") || "adapter" : "none";
    } catch (e) {
      out.webgpu = `error: ${e.message}`;
    }
    return out;
  });
}

/** Open a place link on the page that already has the Solar System open. */
async function goTo(page, hash) {
  // Land, once open, does not follow a new site link: linked from another world's Land it draws a blank ground, and
  // on the same world it stays at its first landing (found by this shoot, 6 Dec). So a landing link is opened as a
  // fresh page load, as a GM pasting it would. Drop this once Land follows links, so the sheet shows if it comes back.
  if (/~surface/.test(hash)) {
    // A goto that differs only in its hash is not a page load, so leave the page first.
    await page.goto("about:blank");
    await page.goto(`${base}${hash}`);
    if (ctx) ctx.reloaded = true;
    return;
  }
  await page.evaluate((h) => (location.hash = h), hash);
  await page.waitForFunction((h) => decodeURIComponent(location.hash).startsWith(decodeURIComponent(h.split("?")[0])), hash, { timeout: 30000 }).catch(() => {});
}

/** The rung's View style buttons as offered: name, disabled, why (its title), pressed. */
async function styleButtons(page) {
  const scope = page.locator(CONTROLS).first();
  let g = scope.getByRole("group", { name: "View style", exact: true });
  if (!(await g.isVisible().catch(() => false)) && (await scope.locator("[data-view-more]").count())) {
    await scope.locator("[data-view-more]").click().catch(() => {});
    g = scope.getByRole("group", { name: "View style", exact: true });
  }
  if (!(await g.count())) return { group: null, buttons: [] };
  const buttons = await g.locator("button").evaluateAll((bs) => bs.map((b) => ({ name: b.textContent.trim(), disabled: b.disabled || b.getAttribute("aria-disabled") === "true", why: b.title || b.getAttribute("aria-description") || "", pressed: b.getAttribute("aria-pressed") === "true" })));
  return { group: g, buttons };
}

/** Wait until the view has stopped working things out, then the rung's own settle time. */
async function settle(page, rung, rec) {
  const t = Date.now();
  await page.waitForFunction((src) => !new RegExp(src).test(document.querySelector("main, .app, body")?.innerText ?? ""), BUSY.source, { timeout: rung.waitMs ?? 240000, polling: 1000 }).catch(() => (rec.note = [rec.note, "still working when shot"].filter(Boolean).join("; ")));
  await page.waitForTimeout(rung.settleMs ?? 4000);
  rec.wait_s = Math.round((Date.now() - t) / 1000);
}

/** The view's own picture: the biggest visible canvas on the page (null when the rung draws none). */
async function mainCanvas(page) {
  const i = await page.evaluate(() => {
    let best = -1;
    let area = 0;
    document.querySelectorAll("canvas").forEach((c, k) => {
      const r = c.getBoundingClientRect();
      const s = getComputedStyle(c);
      const a = r.width * r.height;
      if (a > area && s.visibility !== "hidden" && s.display !== "none" && r.width > 50 && r.height > 50) ((area = a), (best = k));
    });
    return best;
  });
  return i >= 0 ? page.locator("canvas").nth(i) : null;
}

/** The view's picture: the window clipped to its canvas, with whatever the view draws over it (labels, dots, a
 * walk pad). Hiding everything but the canvas made views that draw in the page (galaxies nearby's haloes) look empty. */
async function canvasAlone(page, canvas, path) {
  const box = await canvas.boundingBox();
  if (!box) return canvas.screenshot(path ? { path } : {});
  return page.screenshot({ ...(path ? { path } : {}), clip: box });
}

/** A 24 by 24 grey thumbnail of a PNG (0 to 1), and how much of it is not near black (an empty view reads ~0). */
async function thumbOf(page, png) {
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const t = document.createElement("canvas");
    t.width = t.height = 24;
    const g = t.getContext("2d");
    g.drawImage(img, 0, 0, 24, 24);
    const d = g.getImageData(0, 0, 24, 24).data;
    const thumb = [];
    for (let i = 0; i < d.length; i += 4) thumb.push(Math.round(((d[i] + d[i + 1] + d[i + 2]) / 765) * 1000) / 1000);
    return { thumb, lit: Math.round((thumb.filter((v) => v > 0.04).length / thumb.length) * 100) / 100 };
  }, png.toString("base64"));
}

async function shootOne(page, rung, style, rec) {
  const dir = join(out, rung.id);
  mkdirSync(dir, { recursive: true });
  await page.mouse.move(VIEW.width - 2, VIEW.height - 2);
  await page.screenshot({ path: join(dir, `${style}.png`) });
  const canvas = await mainCanvas(page);
  const png = canvas ? await canvasAlone(page, canvas).catch(() => null) : null;
  if (png) {
    writeFileSync(join(dir, `${style}-view.png`), png);
    rec.view_file = `${rung.id}/${style}-view.png`;
    Object.assign(rec, await thumbOf(page, png));
  }
  else rec.note = [rec.note, "no canvas: the view draws in the page itself"].filter(Boolean).join("; ");
  const was = against?.shots.find((x) => x.rung === rung.id && x.style === style && x.thumb);
  if (was && rec.thumb) {
    rec.diff = Math.round((rec.thumb.reduce((t, v, i) => t + Math.abs(v - was.thumb[i]), 0) / rec.thumb.length) * 1000) / 1000;
    rec.changed = rec.diff > 0.03;
  }
  rec.file = `${rung.id}/${style}.png`;
  rec.shown = true;
}

const report = { schema: "sse.ladder-shoot/1", base, commit: null, at: new Date().toISOString(), date_pinned: LADDER_DATE, gpu: null, shots: [] };
try {
  report.commit = readFileSync(".git/HEAD", "utf8").trim().startsWith("ref:") ? null : readFileSync(".git/HEAD", "utf8").trim();
} catch {}
mkdirSync(out, { recursive: true });
const browser = await chromium.launch(launch);
const context = await browser.newContext({ viewport: VIEW });
await context.addInitScript(clockScript(at(LADDER_DATE)));
const page = await context.newPage();
const workers = [];
page.on("worker", (w) => workers.push(w));
const errors = [];
page.on("pageerror", (e) => errors.push(e.message.split("\n")[0]));
const t0 = Date.now();
let ctx = null;
try {
  await openSol(page, base);
  report.gpu = await gpuOf(page);
  console.log(`drawing with ${report.gpu.webgl}; WebGPU ${report.gpu.webgpu}`);
  // The system's address and its worlds' addresses, as the chart names them (place links carry them).
  const sys = await page.evaluate(() => {
    const n = document.querySelector("[aria-roledescription='3D chart'] [data-body], [data-body]");
    return n?.getAttribute("data-body")?.split("/").slice(0, 2).join("/") ?? "";
  });
  ctx = { sys, page, base, ask: kernelAsk, goTo: (h) => goTo(page, h) };
  // The rungs inside the Solar System first, the scales above it last: coming back down from the galaxy reopens the
  // campaign at its start date (1 Jan 2000) rather than the pinned one, which would move every world's light. The
  // sheet still reads top to bottom.
  const above = (r) => !r.missing && /^#chart\/(web|cluster|galaxy)/.test(r.hash({ sys: "" }));
  // The points of interest are shot between the two, for the same reason.
  for (const rung of [...RUNGS.filter((r) => !above(r)), "poi", ...RUNGS.filter(above)]) {
    if (rung === "poi") {
      if (withPoi) await shootPois(ctx);
      continue;
    }
    if (only.length && !only.includes(rung.id)) continue;
    // A landing link is a page load, and a page load leaves the scales above the system on the start campaign's
    // (Kestrel's), not the Solar System's: open the Solar System again by its door before the first of them.
    if (above(rung) && ctx.reloaded) {
      ctx.reloaded = false;
      await openSol(page, base);
    }
    if (rung.missing) {
      report.shots.push({ rung: rung.id, n: rung.n, title: rung.title, style: null, shown: false, missing: rung.missing });
      console.log(`--      ${rung.n} ${rung.id}: no view exists (${rung.missing})`);
      continue;
    }
    const ts = Date.now();
    const base_rec = { rung: rung.id, n: rung.n, title: rung.title };
    try {
      await goTo(page, rung.hash(ctx));
      if (rung.prepare) await rung.prepare(page, ctx, base_rec);
      await settle(page, rung, base_rec);
    } catch (e) {
      report.shots.push({ ...base_rec, style: null, shown: false, error: `could not open: ${String(e.message).split("\n")[0]}` });
      console.log(`FAIL    ${rung.n} ${rung.id}: could not open (${String(e.message).split("\n")[0]})`);
      await page.screenshot({ path: join(out, `${rung.id}-fail.png`) }).catch(() => {});
      continue;
    }
    const offered = await styleButtons(page);
    for (const style of styles) {
      const rec = { ...base_rec, style };
      const errs = errors.length;
      const b = offered.buttons.find((x) => x.name === style);
      try {
        if (!offered.group) {
          if (style !== (rung.onlyStyle ?? "True")) throw Object.assign(new Error("no View style choice on this screen"), { offered: false });
        } else if (!b) {
          throw Object.assign(new Error("not offered"), { offered: false });
        } else if (b.disabled) {
          throw Object.assign(new Error(`greyed${b.why ? `: ${b.why}` : ""}`), { offered: false });
        } else if ((await offered.group.getByRole("button", { name: style, exact: true }).getAttribute("aria-pressed")) !== "true") {
          await offered.group.getByRole("button", { name: style, exact: true }).click();
          if (rung.afterStyle) await rung.afterStyle(page, ctx, style, rec);
          await settle(page, rung, rec);
        }
        await shootOne(page, rung, style, rec);
      } catch (e) {
        rec.shown = false;
        if (e.offered === false) rec.offered = false;
        rec.why = String(e.message).split("\n")[0];
      }
      rec.errors = errors.slice(errs, errs + 5);
      report.shots.push(rec);
      const tag = rec.shown ? (rec.changed ? "CHANGED" : rec.lit === 0 ? "EMPTY  " : "shot   ") : rec.offered === false ? "--     " : "FAIL   ";
      console.log(`${tag} ${rung.n} ${rung.id} ${style}${rec.diff !== undefined ? ` ${rec.diff}` : ""}${rec.why ? ` (${rec.why})` : ""}${rec.note ? ` [${rec.note}]` : ""}`);
    }
    // Back to True, so the next rung opens in the style the ladder is about.
    const t = (await styleButtons(page)).group?.getByRole("button", { name: "True", exact: true });
    if (t && (await t.isEnabled().catch(() => false))) await t.click().catch(() => {});
    console.log(`        ${rung.id} in ${Math.round((Date.now() - ts) / 1000)} s`);
  }
} finally {
  report.seconds = Math.round((Date.now() - t0) / 1000);
  writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 1));
  await sheet(context).catch((e) => console.log(`no sheet: ${e.message}`));
  await browser.close();
  server?.kill();
}
const n = (f) => report.shots.filter(f).length;
console.log(`${n((x) => x.shown)} pictures, ${n((x) => x.offered === false)} styles not offered, ${n((x) => x.shown === false && x.offered !== false && !x.missing)} failed, ${n((x) => x.missing)} rungs with no view, ${n((x) => x.changed)} changed, in ${report.seconds} s; ${join(out, "sheet.png")}`);

/** One kernel request, asked inside the page's own kernel worker (as the shell's session asks it), so the scan reads
 * exactly the world the page draws. The worker answers by postMessage; the answer to this id is kept here. */
async function kernelAsk(req) {
  // The newest kernel worker: a landing link is a page load, which starts a new one.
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

/** Every labelled feature the region scans find on a world, as {id, kind, name, notable, lat, lon, size_m, from}. */
async function scanWorld(ctx, w) {
  const found = new Map();
  for (const [lat, lon] of w.centres) {
    const r = await kernelAsk({ op: "read_ground_character", system: ctx.sys, body: `${ctx.sys}/${w.body}`, quick: true, site: { lat_deg: lat, lon_deg: lon, ...POI_SCAN } });
    if (r.type !== "ground_read") {
      console.log(`  ${w.id} scan at ${lat},${lon}: ${r.message ?? r.type}`);
      continue;
    }
    const g = r.ground;
    for (const x of g.landforms?.stamped ?? []) if (x.label) found.set(x.label.id, { id: x.label.id, kind: x.label.kind, name: x.label.name, notable: x.label.notable, lat: x.lat_deg, lon: x.lon_deg, size_m: x.size_m, height_m: x.height_m, from: "landform" });
    for (const x of g.rivers ?? []) {
      const l = x.label;
      const at = x.mouth ?? x.points?.[Math.floor((x.points?.length ?? 1) / 2)] ?? null;
      if (l && at) found.set(l.id, { id: l.id, kind: l.kind, name: l.name, notable: l.notable, lat: at.lat_deg ?? at[0], lon: at.lon_deg ?? at[1], size_m: x.width_m ?? 50, from: "river" });
    }
    for (const x of g.features ?? []) if (x.extent_km <= 30) found.set(x.id, { id: x.id, kind: x.kind, name: x.name, notable: x.notable, lat: x.lat_deg, lon: x.lon_deg, size_m: x.extent_km * 1000, from: "register" });
  }
  return [...found.values()];
}

/** Up to `per` features: notable first, one per kind, the biggest of each. */
function pickPois(list, per) {
  const best = new Map();
  for (const f of [...list].sort((a, b) => Number(b.notable) - Number(a.notable) || (b.size_m ?? 0) - (a.size_m ?? 0))) if (!best.has(f.kind)) best.set(f.kind, f);
  return [...best.values()].slice(0, per);
}

/** From the drone (40 m up, Land's own), come in toward the feature, which lies `back` metres north (Land faces north
 * on arrival), until its centre is a comfortable distance ahead, then tip the camera down so it fills the middle of
 * the frame. Keys fly the drone, a vertical drag tips it (0.004 rad a pixel, Surface.svelte). */
async function frameFromDrone(page, back, size) {
  const stage = page.locator("[data-surface] .stage").first();
  await stage.focus().catch(() => {});
  const want = Math.max(size * 0.5, 200);
  const fly = Math.max(0, Math.min(1800, back - want));
  const fast = 14 * 4; // the drone's speed with Shift, m/s
  if (fly > 0) {
    await page.keyboard.down("Shift");
    await page.keyboard.down("ArrowUp");
    await page.waitForTimeout((fly / fast) * 1000);
    await page.keyboard.up("ArrowUp");
    await page.keyboard.up("Shift");
  }
  const ahead = back - fly;
  const pitch = Math.atan2(40, ahead) + 0.08;
  const box = await stage.boundingBox();
  if (box) {
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + pitch / 0.004, { steps: 8 });
    await page.mouse.up();
  }
  // The baked ground follows the eye: let it catch up with the flight before the shot.
  const rec = {};
  await settle(page, { settleMs: 10000 }, rec);
  return { flown_m: Math.round(fly), ahead_m: Math.round(ahead), pitch_deg: Math.round(((pitch * 180) / Math.PI) * 10) / 10 };
}

async function shootPois(ctx) {
  const dir = join(out, "poi");
  mkdirSync(dir, { recursive: true });
  report.poi = [];
  for (const w of POI_WORLDS) {
    if (poiOnly && list("--only").length && !list("--only").includes(w.id)) continue;
    const t = Date.now();
    const all = await scanWorld(ctx, w).catch((e) => (console.log(`  ${w.id}: ${e.message}`), []));
    const picks = pickPois(all, w.per);
    console.log(`poi     ${w.id}: ${all.length} labelled features in reach (${[...new Set(all.map((f) => f.kind))].join(", ") || "none"}); shooting ${picks.length}`);
    for (const f of picks) {
      // South of the feature by the stand-off, looking north at it.
      const back = poiStandOff(f.size_m ?? 500);
      const rec = { world: w.name, body: w.body, ...f, stand_off_m: Math.round(back), shots: [] };
      try {
        const lat = f.lat - (back / w.radius_m) * (180 / Math.PI);
        rec.site = [Math.round(lat * 1e5) / 1e5, Math.round(f.lon * 1e5) / 1e5];
        await goTo(page, worldLink(ctx, w.body, "surface", `site=${rec.site[0]},${rec.site[1]}&time=midday`));
        await onTheGround(page);
        rec.landed_at = await page.locator("[data-surface]").first().getAttribute("data-site").catch(() => null);
        // Points of interest are photographs: True, whatever the last rung left pressed.
        const t = (await styleButtons(page)).group?.getByRole("button", { name: "True", exact: true });
        if (t && (await t.getAttribute("aria-pressed")) !== "true") await t.click();
        await settle(page, { settleMs: 6000 }, rec);
        const base_name = `${w.id}-${f.kind}-${f.id.replace(/[^\w.-]+/g, "_")}`.slice(0, 90);
        for (const [how, drone] of [["ground", false], ["drone", true]]) {
          const box = page.locator("[data-drone]").first();
          if ((await box.count()) && (await box.isChecked()) !== drone) {
            await box.setChecked(drone);
            await page.waitForTimeout(3000);
          } else if (drone && !(await box.count())) continue;
          if (drone) rec.drone = await frameFromDrone(page, back, f.size_m ?? 500);
          const file = `poi/${base_name}-${how}.png`;
          const canvas = await mainCanvas(page);
          if (canvas) await canvasAlone(page, canvas, join(out, file));
          else await page.screenshot({ path: join(out, file) });
          rec.shots.push(file);
          // The whole window too: the site, the cave and feature lines, the hour.
          await page.screenshot({ path: join(out, file.replace(/\.png$/, "-window.png")) });
        }
        await page.locator("[data-drone]").first().setChecked(false).catch(() => {});
        console.log(`poi     ${w.id} ${f.kind} "${f.name}" ${Math.round(f.size_m ?? 0)} m${f.notable ? " notable" : ""}`);
      } catch (e) {
        rec.error = String(e.message).split("\n")[0];
        console.log(`FAIL    poi ${w.id} ${f.id}: ${rec.error}`);
      }
      report.poi.push(rec);
    }
    report.poi_scans = { ...(report.poi_scans ?? {}), [w.id]: { found: all.length, kinds: [...new Set(all.map((f) => f.kind))], seconds: Math.round((Date.now() - t) / 1000) } };
    writeFileSync(join(dir, `${w.id}-features.json`), JSON.stringify(all, null, 1));
  }
  writeFileSync(join(dir, "poi.json"), JSON.stringify(report.poi, null, 1));
}

/** The whole ladder on one page: a row per rung, a column per style, each cell the view's own picture or why not. */
async function sheet(ctx) {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const rows = [];
  for (const rung of RUNGS) {
    const mine = report.shots.filter((x) => x.rung === rung.id);
    if (!mine.length) continue;
    const cells = styles.map((st) => {
      const x = mine.find((m) => m.style === st);
      if (rung.missing) return `<td class="no">no view exists</td>`;
      if (!x) return `<td class="no">${esc(mine[0]?.error ?? "")}</td>`;
      if (!x.shown) return `<td class="no">${esc(x.why ?? x.error ?? "")}</td>`;
      return `<td><a href="${esc(x.file)}"><img src="${esc(x.view_file ?? x.file)}"></a><div>${x.changed ? "<b>changed</b> " : ""}${x.lit === 0 ? "<b>empty</b> " : ""}${esc(x.note ?? "")}${x.errors?.length ? ` · ${x.errors.length} page error(s)` : ""}</div></td>`;
    });
    rows.push(`<tr><th>${rung.n}. ${esc(rung.title)}</th>${cells.join("")}</tr>`);
  }
  const poiRows = (report.poi ?? []).map((p) => `<tr><th>${esc(p.world)}: ${esc(p.name)}<div>${esc(p.kind)}${p.notable ? ", notable" : ""}, ${Math.round(p.size_m ?? 0)} m; ${esc(p.id)}; from ${p.stand_off_m} m south${p.error ? `; ${esc(p.error)}` : ""}</div></th>${p.shots.map((f) => `<td><a href="${esc(f)}"><img src="${esc(f)}"></a></td>`).join("")}</tr>`);
  if (poiRows.length) rows.push(`<tr><th colspan="${styles.length + 1}">Points of interest (ground, drone)</th></tr>`, ...poiRows);
  const html = `<!doctype html><meta charset="utf-8"><style>body{font:13px system-ui;background:#111;color:#ddd;margin:16px}table{border-collapse:collapse}th,td{border:1px solid #333;padding:4px;vertical-align:top}th{width:150px;text-align:left}td{width:360px}img{width:360px;display:block}td.no{color:#888;font-style:italic}div{color:#aaa;font-size:11px}</style>
<h1>Photoreal ladder · ${esc(report.at)} · ${esc(report.gpu?.webgl)}</h1><table><tr><th></th>${styles.map((s) => `<th>${esc(s)}</th>`).join("")}</tr>${rows.join("")}</table>`;
  writeFileSync(join(out, "sheet.html"), html);
  const p = await ctx.newPage();
  await p.goto(pathToFileURL(join(out, "sheet.html")).href);
  await p.screenshot({ path: join(out, "sheet.png"), fullPage: true });
  await p.close();
}
