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
import { pinClock } from "../../tests/ui/nav.mjs";
import { SHOTS, at, chart, GPU_ARGS, openAndFrame } from "./match-frame.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const argv = process.argv.slice(2);
const arg = (k, d) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : d;
};
const flag = (k) => argv.includes(k);
const out = resolve(arg("--out", "match-out"));
const only = arg("--only", "")?.split(",").filter(Boolean) ?? [];


let base = arg("--base", "");
let server = null;
if (!base) {
  const port = 9700 + Math.floor(Math.random() * 90);
  base = `http://localhost:${port}/`;
  server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 400));
}
const launch = { headless: !flag("--headed"), ...(arg("--channel") ? { channel: arg("--channel") } : {}) };
if (flag("--gpu")) launch.args = GPU_ARGS;
mkdirSync(out, { recursive: true });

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
      await openAndFrame(page, base, s, rec, { settleMs: Number(arg("--settle", "3000")) });
      await page.waitForTimeout(300);
      const el = page.locator(chart);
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
