#!/usr/bin/env node
// MATCH1 shots: SSE4's True view of a Solar System world at the pose of a famous photograph (handover/packages/MATCH1.md).
//   node scripts/trailer/match-shots.mjs --out DIR [--only mars-viking-global,io-true-colour] [--base URL] [--gpu --headed --channel chrome]
// Each shot opens the Solar System on the photograph's date (the device clock pinned to it), picks the world on the
// system chart (a moon through its planet's frame), shows True with the HUD off at the picture's exposure, comes in to
// the given distance, turns to the picture's face, lets the finish settle and saves `<id>.png` with `<id>.json` (what
// was drawn: tier, quality, frame, distance, notes). Side-by-side stills are made by match-still.mjs from the
// reference folders in project files `sse4/match/<id>/` (never in the repo). Nothing is written to a campaign.
// Without --base it serves packages/shell/dist (scripts/build-shell.sh first). On AC-ProArt use --channel chrome.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { view, pinClock } from "../../tests/ui/nav.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const argv = process.argv.slice(2);
const arg = (k, d) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : d;
};
const flag = (k) => argv.includes(k);
const out = resolve(arg("--out", "match-out"));
const only = arg("--only", "")?.split(",").filter(Boolean) ?? [];

// The shots. `world` is the body's name on the chart; `inside` its planet when it is a moon. `date` pins the device
// clock (the Solar System opens on the device's present). `fill` is the share of the frame's short side the world's
// disc should span (default 0.8; the camera zooms until the drawn disc measures that);
// `keys` turn the camera (arrows: 0.12 rad of yaw, 0.1 of pitch); `exposure` is the picture's ("Eye" or "Long exposure").
const SHOTS = [
  { id: "mercury-messenger", world: "Mercury", exposure: "Eye" },
  { id: "venus-mariner10", world: "Venus", date: "1974-02-06T00:00:00Z", exposure: "Eye" },
  { id: "blue-marble", world: "Earth", date: "1972-12-07T10:39:00Z", exposure: "Eye" },
  { id: "earthrise", world: "Moon", inside: "Earth", date: "1968-12-24T16:40:00Z", exposure: "Eye" },
  { id: "apollo11-earth-over-moon", world: "Moon", inside: "Earth", exposure: "Eye" },
  { id: "mars-viking-global", world: "Mars", exposure: "Eye" },
  { id: "phobos-hirise", world: "Phobos", inside: "Mars", exposure: "Eye" },
  { id: "ceres-dawn", world: "Ceres", exposure: "Eye" },
  { id: "vesta-dawn", world: "Vesta", exposure: "Eye" },
  { id: "jupiter-marble", world: "Jupiter", date: "2019-02-12T17:30:00Z", exposure: "Eye" },
  { id: "io-true-colour", world: "Io", inside: "Jupiter", exposure: "Eye" },
  { id: "europa", world: "Europa", inside: "Jupiter", exposure: "Eye" },
  { id: "ganymede-juno", world: "Ganymede", inside: "Jupiter", date: "2021-06-07T16:56:00Z", exposure: "Eye" },
  { id: "callisto-colour", world: "Callisto", inside: "Jupiter", exposure: "Eye" },
  { id: "saturn-portrait", world: "Saturn", date: "2004-10-06T00:00:00Z", exposure: "Eye" },
  { id: "saturn-northern-summer", world: "Saturn", date: "2016-04-25T00:00:00Z", exposure: "Eye", keys: ["ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp"] },
  { id: "enceladus-cassini", world: "Enceladus", inside: "Saturn", exposure: "Eye" },
  { id: "rhea-full", world: "Rhea", inside: "Saturn", exposure: "Eye" },
  { id: "titan-cassini-infrared", world: "Titan", inside: "Saturn", exposure: "Eye" },
  { id: "uranus-voyager", world: "Uranus", date: "1986-01-17T00:00:00Z", exposure: "Eye" },
  { id: "miranda", world: "Miranda", inside: "Uranus", date: "1986-01-24T00:00:00Z", exposure: "Eye" },
  { id: "neptune-voyager", world: "Neptune", date: "1989-08-20T00:00:00Z", exposure: "Eye" },
  { id: "triton-voyager", world: "Triton", inside: "Neptune", date: "1989-08-25T00:00:00Z", exposure: "Eye" },
  { id: "pluto-colour", world: "Pluto", date: "2015-07-14T11:00:00Z", exposure: "Eye" },
];

const at = (s) => (s ? Date.parse(s) : Date.UTC(2026, 10, 26, 12, 0, 0));
let base = arg("--base", "");
let server = null;
if (!base) {
  const port = 9700 + Math.floor(Math.random() * 90);
  base = `http://localhost:${port}/`;
  server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 400));
}
const launch = { headless: !flag("--headed"), ...(arg("--channel") ? { channel: arg("--channel") } : {}) };
if (flag("--gpu")) launch.args = ["--enable-unsafe-webgpu", "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11", "--force_high_performance_gpu"];
mkdirSync(out, { recursive: true });

const chart = "[aria-roledescription='3D chart']";
async function pinOf(page, name) {
  return page.locator(`${chart} [data-body]`).filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) }).first();
}
async function settle(page) {
  await page.waitForFunction((c) => !document.querySelector(c)?.getAttribute("data-flying"), chart, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(600);
}

const results = [];
try {
  for (const s of SHOTS) {
    if (only.length && !only.includes(s.id)) continue;
    const browser = pinClock(await chromium.launch(launch), at(s.date));
    const page = await (await browser.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const rec = { id: s.id, world: s.world, date: s.date ?? "2026-11-26T12:00:00Z", ok: false };
    try {
      await page.goto(base);
      await page.waitForSelector('[data-door="sol"]:not([disabled])', { timeout: 60000 });
      await page.locator('[data-door="sol"]').click();
      await page.waitForSelector("[data-motion]", { timeout: 120000 });
      await view(page, "View style", "True");
      await page.waitForSelector(chart, { timeout: 30000 });
      for (const step of s.inside ? [s.inside, s.world] : [s.world]) {
        const pin = await pinOf(page, step);
        await pin.waitFor({ timeout: 60000 });
        await pin.click({ force: true });
        await settle(page);
      }
      // Chosen: the world's frame should be the one shown (a moon is entered through its planet).
      rec.frameOk = (await page.locator(chart).getAttribute("data-frame"))?.split("/").length === (s.inside ? 4 : 3);
      await view(page, "Exposure", s.exposure ?? "Eye").catch((e) => (rec.exposureNote = String(e.message).slice(0, 120)));
      await view(page, "HUD", "Off");
      // The measure and the snap see the drawing alone: every overlay (the world's card, the notes, the controls)
      // hidden while they look, shown again for the zoom buttons.
      const ALONE = "body *:not(canvas){visibility:hidden !important} canvas.gpu{visibility:visible !important}";
      const alone = () => page.addStyleTag({ content: ALONE });
      // Come in or out until the world's disc spans `fill` of the frame: the disc is measured on the canvas as the
      // run of non-black pixels through the centre row (the world sits at the centre of its own frame).
      for (let i = 0; i < 30; i++) {
        await settle(page);
        // Measured on a screenshot of the canvas (a WebGPU canvas cannot be read back once presented).
        const tag = await alone();
        const png = (await page.locator(`${chart} canvas.gpu`).screenshot()).toString("base64");
        await tag.evaluate((t) => t.remove());
        const span = await page.evaluate(async (b64) => {
          const img = new Image();
          img.src = `data:image/png;base64,${b64}`;
          await img.decode();
          const g = document.createElement("canvas");
          (g.width = img.width), (g.height = img.height);
          const x = g.getContext("2d");
          x.drawImage(img, 0, 0);
          // The disc's height: the lit pixels' top and bottom within the middle half of the width. A crescent's lit
          // limb still runs the full height, where a cut through the centre row would see only its sliver.
          const w = img.width, h = img.height, x0 = Math.floor(w / 4), x1 = Math.ceil((3 * w) / 4);
          const px = x.getImageData(x0, 0, x1 - x0, h).data;
          let lo = -1, hi = -1;
          for (let y = 0; y < h; y++)
            for (let i = 0; i < x1 - x0; i++) {
              const k = (y * (x1 - x0) + i) * 4;
              if (px[k] + px[k + 1] + px[k + 2] > 24) {
                if (lo < 0) lo = y;
                hi = y;
                break;
              }
            }
          return lo < 0 ? 0 : (hi - lo) / h;
        }, png).catch(() => -1);
        rec.span = span;
        const want = s.fill ?? 0.8;
        if (span <= 0 || Math.abs(span - want) < 0.12) break;
        // Never closer than a disc filling the frame would need (the camera's distance is in the world's radii).
        if (span < want && Number(await page.locator(chart).getAttribute("data-dist")) < 1.4) break;
        const before = await page.locator(chart).getAttribute("data-dist");
        const btn = page.locator(chart).getByRole("button", { name: span < want ? "Zoom in" : "Zoom out" });
        if (await btn.isDisabled()) break;
        await btn.click();
        const moved = await page.waitForFunction(([c, b]) => document.querySelector(c)?.getAttribute("data-dist") !== b, [chart, before], { timeout: 5000 }).then(() => true, () => false);
        if (!moved) break;
      }
      if (s.keys?.length) await page.locator(chart).focus();
      for (const k of s.keys ?? []) await page.keyboard.press(k);
      await settle(page);
      // Every world's surface read (the one kernel worker answers in order, about a minute on the Solar System), then
      // the finish's own word that the frame is sharp (rest state "sharp"), else whatever it reached.
      await page.waitForFunction((c) => !/Reading surfaces/.test(document.querySelector(c)?.textContent ?? ""), chart, { timeout: 420000 }).catch(() => (rec.surfacesNote = "surfaces still reading"));
      await page.waitForTimeout(Number(arg("--settle", "3000")));
      await page.waitForFunction((c) => /\|sharp\|/.test(document.querySelector(`${c} canvas.gpu`)?.getAttribute("data-quality") ?? ""), chart, { timeout: 30000 }).catch(() => (rec.sharpNote = "never sharp"));
      const el = page.locator(chart);
      await alone();
      await page.waitForTimeout(300);
      Object.assign(rec, await el.evaluate((n) => ({
        tier: n.getAttribute("data-tier"),
        look: n.getAttribute("data-look"),
        frame: n.getAttribute("data-frame"),
        dist: n.getAttribute("data-dist"),
        quality: n.querySelector("canvas.gpu")?.getAttribute("data-quality"),
        notes: [...n.querySelectorAll(".note span")].map((x) => x.textContent?.trim()).filter(Boolean),
      })));
      await page.locator(`${chart} canvas.gpu`).screenshot({ path: join(out, `${s.id}.png`) });
      rec.ok = true;
    } catch (e) {
      rec.error = String(e.message).split("\n")[0];
      await page.screenshot({ path: join(out, `${s.id}-fail.png`) }).catch(() => {});
    }
    rec.errors = errors.slice(0, 5);
    results.push(rec);
    writeFileSync(join(out, `${s.id}.json`), JSON.stringify(rec, null, 2));
    console.log(`${rec.ok ? "ok  " : "FAIL"} ${s.id} ${rec.tier ?? ""} ${rec.quality ?? ""} ${rec.error ?? ""}`);
    await browser.close();
  }
} finally {
  server?.kill();
  writeFileSync(join(out, "shots.json"), JSON.stringify(results, null, 2));
}
