#!/usr/bin/env node
// Films the Grand Zoom from the cosmic web down into one chosen galaxy and on to a system grown in it, frame by frame on
// held picture time (CLK4). The opening of the intro video (Alex, 25 Dec 2026) flies out of the galaxy of the collision
// shot and down again: the way out is this film's upper part played backwards, since the journey player only goes down.
// A record for people, never a test gate. Films go to project files, never the repo.
//
//   node scripts/trailer/out-and-in.mjs --out DIR [--universe h2] [--halo u:h2/cell:-1.1.-1/halo:1] [--grow seed]
//        [--fps 30] [--every 1] [--width 1920] [--height 1080] [--scale 1] [--rest 0] [--gpu --channel chrome] [--base URL]
//
// --web N films only the start, N seconds of its slow turn, twice over the same angles from straight on: by light
// (DIR/light) and through the Dark matter and gas lens (DIR/matter), so an edit can go from one to the other and back.
//
// --rest N films N seconds at each stop. Writes DIR/frames/*.png (the journey's pictures alone, on black),
// DIR/frames.json (each frame's journey time, level and width) and DIR/report.json.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { GPU_ARGS } from "./match-frame.mjs";
import { kernelAsk, more } from "../../tests/ui/nav.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const flag = (k) => argv.includes(k);
const out = resolve(arg("--out", "/tmp/out-and-in"));
const seed = arg("--universe", "h2");
const halo = arg("--halo", `u:${seed}/cell:-1.1.-1/halo:1`);
const grow = arg("--grow", "intro-1");
const [fps, every, width, height, scale, rest, web] = [["--fps", 30], ["--every", 1], ["--width", 1920], ["--height", 1080], ["--scale", 1], ["--rest", 0], ["--web", 0]].map(([k, d]) => Number(arg(k, d)));
mkdirSync(join(out, "frames"), { recursive: true });
const t0 = Date.now();
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(4), ...a);

const base = arg("--base");
const port = 9700 + Math.floor(Math.random() * 90);
const server = base ? null : spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
if (server) await new Promise((r) => setTimeout(r, 1500));
const browser = await chromium.launch({ headless: !flag("--headed"), ...(arg("--channel") ? { channel: arg("--channel") } : {}), args: flag("--gpu") ? GPU_ARGS : [] });
const report = { at: new Date().toISOString(), halo, grow, fps, every, scale, errors: [], frames: 0 };
const records = [];
let page;
try {
  page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: "reduce" })).newPage();
  const workers = [];
  page.on("worker", (w) => workers.push(w));
  page.on("pageerror", (e) => report.errors.push(e.message.split("\n")[0]));
  await page.addInitScript((u) => {
    if (!localStorage.getItem("sse4.campaign")) localStorage.setItem("sse4.campaign.next-universe", JSON.stringify(u));
  }, { id: seed, seed });
  await page.goto(`${base ?? `http://localhost:${port}`}/#chart/galaxy//${encodeURIComponent(halo)}`);
  await page.locator("[data-frame-time]").waitFor({ timeout: 120000 });
  const ask = async (req) => {
    const r = await kernelAsk(workers, req);
    const got = typeof r === "string" ? JSON.parse(r) : r;
    log(req.op, JSON.stringify(got).slice(0, 200));
    return got;
  };
  await ask({ op: "set_home", halo });
  // A system in it, for the zoom to come down to (GROW: the same seed grows the same system).
  await more(page, "Make a system");
  const dlg = page.locator("section[aria-label='Make a system']");
  await dlg.getByRole("tab", { name: "Grow a new system" }).click();
  await dlg.getByLabel("Stars").selectOption("1");
  // The first seed of the run (grow-1, grow-2...) that keeps enough worlds round a star of one Sun, the form's own mass.
  let name = grow;
  for (let i = 1; i <= 12; i++) {
    name = `${grow}-${i}`;
    await dlg.getByLabel("Seed").fill(name);
    await dlg.getByRole("button", { name: "Grow it" }).click();
    await page.waitForTimeout(500);
    await dlg.getByRole("button", { name: "Grow it" }).waitFor({ timeout: 180000 });
    const worlds = Number(await dlg.getByLabel("Formation result").getAttribute("data-worlds"));
    log(name, "worlds", worlds);
    if (worlds >= 5) break;
  }
  await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
  await page.waitForFunction((s) => document.querySelector(".place")?.textContent?.includes(s), name, { timeout: 180000 });
  const sys = (await ask({ op: "systems" })).systems?.at(-1)?.system ?? "";
  await ask({ op: "set_star_slot", system: sys });
  await page.screenshot({ path: join(out, "window.png") });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await more(page, "Grand Zoom");
  await page.waitForSelector("[data-journey-player]", { timeout: 180000 });
  await page.waitForFunction(() => document.querySelector("[data-journey-go]")?.textContent?.trim() === "Zoom in", null, { timeout: 900000, polling: 1000 });
  log("every level ready");
  await page.addStyleTag({
    content: `html,body{background:#000!important} body *{visibility:hidden!important} [data-journey-player] canvas{visibility:visible!important} [data-journey-player]{background:#000!important}
      /* The film is the whole window, not the player's square: each level's camera shows more to the sides. */
      [data-journey-player] .square{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important}`,
  });
  await page.evaluate(() => globalThis.ssePictureTime.hold());
  const press = (sel) => page.evaluate((q) => document.querySelector(q).click(), sel);
  const wind = (ms) => page.evaluate((by) => globalThis.ssePictureTime.step(by), ms);
  if (web > 0) {
    // On its way a moment and back up: that undoes the turn the start has taken, so it turns again from none.
    // On a fast graphics card the page can miss the first try, so it is asked for the turn and tried again.
    const turnIs = () => page.evaluate(() => Number(document.querySelector("[data-journey-player]")?.getAttribute("data-journey-turn") ?? "NaN"));
    const straight = async () => {
      for (let go = 0; go < 8; go++) {
        await press("[data-journey-go]");
        for (let i = 0; i < 12 && (i < 2 || (await turnIs()) !== 0); i++) (await wind(90), await page.waitForTimeout(50));
        const at = await turnIs();
        await press("[data-journey-back]");
        await page.waitForTimeout(200);
        log("the start's turn is", at);
        if (at === 0) return;
      }
      throw new Error("the start's turn would not go back to none");
    };
    const film = async (name) => {
      await straight();
      // Drawn afresh at the start, its light or matter in, before the first picture.
      for (let i = 0; i < 10; i++) (await wind(0), await page.waitForTimeout(150));
      mkdirSync(join(out, name), { recursive: true });
      for (let i = 0; i < web * fps; i++) {
        // Drawn twice: the picture on the canvas can be one step behind.
        if (i) (await wind(1000 / fps), await wind(0));
        await page.screenshot({ path: join(out, name, `${String(i).padStart(5, "0")}.png`) });
      }
    };
    await film("light");
    await press("[data-journey-web-lens] label:last-of-type, [data-journey-web-lens] button:last-of-type");
    await page.waitForSelector("[data-journey-web-lens='ready']", { timeout: 300000, state: "attached" });
    await page.waitForSelector("[data-journey-player] [data-web-3d][data-lens='dark-matter']", { timeout: 60000, state: "attached" });
    await film("matter");
  } else await press("[data-journey-go]");
  let still = 0;
  for (let step = 0; !web && step < 90 * fps; step++) {
    await page.evaluate((ms) => globalThis.ssePictureTime.step(ms), 1000 / fps);
    const s = await page
      .evaluate(() => {
        const p = document.querySelector("[data-journey-player]");
        return p && { t: Number(p.getAttribute("data-journey-t") ?? "0"), rung: p.getAttribute("data-journey-rung"), width: document.querySelector("[data-journey-width]")?.textContent ?? "", meter_cd: document.querySelector("[data-meter-cd]")?.getAttribute("data-meter-cd") ?? undefined, go: document.querySelector("[data-journey-go]")?.textContent?.trim(), done: p.hasAttribute("data-journey-done") };
      })
      .catch(() => null);
    if (!s) break;
    if (step % every === 0) {
      const file = `${String(report.frames++).padStart(5, "0")}.png`;
      await page.screenshot({ path: join(out, "frames", file) });
      records.push({ file, ...s });
      if (records.length % 20 === 0) log(records.length, s.t, s.rung, s.width);
    }
    if (s.done) break;
    if (s.go === "Go on" && ++still > rest * fps) (await page.evaluate(() => document.querySelector("[data-journey-go]").click()), (still = 0));
  }
} catch (e) {
  report.errors.push(`script: ${e.message.split("\n").slice(0, 3).join(" ")}`);
  await page?.screenshot({ path: join(out, "fail.png") }).catch(() => {});
}
report.seconds = Math.round((Date.now() - t0) / 1000);
writeFileSync(join(out, "frames.json"), JSON.stringify(records));
writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2));
log(JSON.stringify(report));
await browser.close();
server?.kill();
process.exit(report.errors.length ? 1 : 0);
