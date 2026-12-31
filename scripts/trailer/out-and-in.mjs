#!/usr/bin/env node
// Films the Grand Zoom from the cosmic web down into one chosen galaxy and on to a system grown in it, frame by frame on
// held picture time (CLK4). The opening of the intro video (Alex, 25 Dec 2026) flies out of the galaxy of the collision
// shot and down again: the way out is this film's upper part played backwards, since the journey player only goes down.
// A record for people, never a test gate. Films go to project files, never the repo.
//
//   node scripts/trailer/out-and-in.mjs --out DIR [--universe h2] [--halo u:h2/cell:-1.1.-1/halo:1] [--grow seed]
//        [--fps 30] [--every 1] [--width 1920] [--height 1080] [--scale 1] [--rest 0] [--quality full] [--gpu --channel chrome] [--base URL]
//
// --web N films only the start, N seconds of its slow turn, twice over the same angles from straight on: by light
// (DIR/light) and through the Dark matter and gas lens (DIR/matter), so an edit can go from one to the other and back.
//
// --starter varrow --body ixora goes on down to a world of a system the app brings, in True at real scale: the levels
// below the galaxy are the app's own pictures, filling the window. --with-star ends on the
// world and its star together. --room-ms N waits for each of them to be drawn; --from-t N
// films only from that second of the journey, --to-t N only up to it.
//
// --labels keeps a few of the app's own words in the picture: the ring and name on where the zoom is going, the names of
// the galaxies passed that have one, and in the system each world's name and orbit line.
// --name HALO=NAME (as often as wanted) names a galaxy first, the home galaxy too.
//
// --matter goes down through the web's dark matter and gas, as the app does; left out, by its light.
//
// --rest N films N seconds at each stop. Writes DIR/frames/*.png (the journey's pictures alone, on black),
// DIR/frames.json (each frame's journey time, level and width) and DIR/report.json.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { PRESENT_S } from "../../packages/ui-contract/src/present.ts";
import { GPU_ARGS } from "./match-frame.mjs";
import { drive } from "../../tests/ui/harness.mjs";
import { kernelAsk, more } from "../../tests/ui/nav.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const flag = (k) => argv.includes(k);
const out = resolve(arg("--out", "/tmp/out-and-in"));
const seed = arg("--universe", "h2");
const halo = arg("--halo", `u:${seed}/cell:-1.1.-1/halo:1`);
const grow = arg("--grow", "intro-1");
const starter = arg("--starter");
const body = arg("--body");
const from = Number(arg("--from-t", "0"));
const until = Number(arg("--to-t", "1e9"));
const roomMs = Number(arg("--room-ms", "300"));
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
  // Held at Full on a graphics card: on Auto a view in motion is drawn at one pixel a point, and a 4K film of it enlarged.
  const quality = arg("--quality", flag("--gpu") ? "full" : "");
  if (quality) await page.addInitScript((q) => localStorage.setItem("sse4.render.quality", q), quality);
  const workers = [];
  page.on("worker", (w) => workers.push(w));
  page.on("pageerror", (e) => report.errors.push(e.message.split("\n")[0]));
  await page.addInitScript((u) => {
    if (!localStorage.getItem("sse4.campaign")) localStorage.setItem("sse4.campaign.next-universe", JSON.stringify(u));
  }, { id: seed, seed });
  // Over True the lines wait to be asked for: names and orbit lines on, the grid and the coloured structures off.
  if (flag("--labels"))
    await page.addInitScript(() => {
      const hud = { hud: true, hudOff: ["scale", "structure"] };
      localStorage.setItem("sse4.view", JSON.stringify({ style: "true", ...hud }));
      localStorage.setItem("sse4.hud.system", JSON.stringify(hud));
      localStorage.setItem("sse4.zoom.mark", "1");
    });
  await page.goto(`${base ?? `http://localhost:${port}`}/#chart/galaxy//${encodeURIComponent(halo)}`);
  await page.locator("[data-frame-time]").waitFor({ timeout: 120000 });
  const ask = async (req) => {
    const r = await kernelAsk(workers, req);
    const got = typeof r === "string" ? JSON.parse(r) : r;
    log(req.op, JSON.stringify(got).slice(0, 200));
    return got;
  };
  await ask({ op: "set_home", halo });
  for (const [i, k] of argv.entries()) {
    if (k !== "--name") continue;
    const [address, text] = argv[i + 1].split("=");
    const named = await ask({ op: "send_intent", seat: "gm", intent: { kind: "rename", address, layer: "common", text, at_yr: 0 }, at_s: Number(PRESENT_S) });
    if (!/"applied"/.test(JSON.stringify(named))) throw new Error(`${address} was not named`);
  }
  if (starter) {
    await drive(page, "starter", { id: starter }, { timeout: 60000 });
    await page.locator(`[data-address*="sys:${starter}"]`).first().waitFor({ state: "attached", timeout: 180000 });
    const sys = (await ask({ op: "systems" })).systems?.find((x) => x.system.endsWith(`sys:${starter}`))?.system ?? "";
    await ask({ op: "set_star_slot", system: sys });
    // The world's address goes by its place in the system, so it is read off the system's page.
    await page.evaluate((h) => (location.hash = h), `#chart/system/${encodeURIComponent(sys)}~system`);
    await page.waitForTimeout(4000);
    const all = await page.evaluate(() => [...document.querySelectorAll("[data-address],[data-body]")].map((e) => [e.getAttribute("data-address") ?? e.getAttribute("data-body"), e.textContent.trim().slice(0, 40)]));
    log("bodies", JSON.stringify(all).slice(0, 600));
    const world = body && all.find(([at, words]) => at.startsWith(`${sys}/`) && words.toLowerCase().includes(body))?.[0];
    log("system", sys, "world", world);
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "True" && b.getAttribute("aria-pressed") !== "true")?.click());
    await page.waitForTimeout(3000);
    // At real scale, close to the world: the zoom ends on the view in front.
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Real" && b.getAttribute("aria-pressed") !== "true")?.click());
    await page.waitForTimeout(3000);
    if (world) await drive(page, "camera", { address: world, move: "frame" });
    await page.waitForTimeout(3000);
    // Framed with its star, the zoom ends on the two together; framed alone (the default), on the world. The system view
    // pulls back only about a million km from a world, so the world alone has no star in sight until the zoom is that close:
    // an edit takes the way in from the first film and the world from the second.
    if (flag("--with-star")) await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^With /.test(x.textContent.trim()))?.click());
    await page.waitForTimeout(20000);
  } else {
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
  }
  await page.screenshot({ path: join(out, "window.png") });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  // The Play desk can give the picture the whole window, which the levels below the galaxy need.
  if (starter) (await page.getByRole("button", { name: "Play", exact: true }).first().click(), await page.waitForTimeout(3000), await page.screenshot({ path: join(out, "play.png") }));
  await more(page, "Grand Zoom");
  if (starter) (await page.waitForSelector("[data-journey-player]", { timeout: 180000 }), await drive(page, "credit", { on: false }), await drive(page, "fill", { on: true }));
  await page.waitForSelector("[data-journey-player]", { timeout: 180000 });
  await page.waitForFunction(() => document.querySelector("[data-journey-go]")?.textContent?.trim() === "Zoom in", null, { timeout: 900000, polling: 1000 });
  log("every level ready");
  await page.addStyleTag({
    content: `html,body{background:#000!important} body *{visibility:hidden!important} [data-journey-player] canvas{visibility:visible!important} [data-journey-player]{background:#000!important}
      /* The galaxies nearby are drawn as a picture of shapes, not on a canvas: left hidden, that whole level is missing. */
      [data-journey-layer=cluster]:not(.hidden) svg,[data-journey-layer=cluster]:not(.hidden) svg *{visibility:visible!important} [data-journey-layer=cluster] svg{overflow:visible!important}
      /* The film is the whole window, not the player's square: each level's camera shows more to the sides. */
      [data-journey-player] .square{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important}
      ${flag("--labels")
        ? `/* A few labels: the ring on the destination, the galaxies passed, and the worlds' names over their orbit lines. */
      [data-journey-mark],[data-journey-mark] *,body:has([data-journey-room]) [data-body] .name{visibility:visible!important}
      body:has([data-journey-room]) [data-body] .name{background:none!important;border:0!important;box-shadow:none!important;color:#e8e8e8!important;font-style:normal!important;text-shadow:0 0 3px #000,0 0 3px #000!important}
      /* Big enough to read in a video on a phone. */
      [data-journey-mark] p{font-size:27px!important}[data-journey-mark] p span{font-size:20px!important}.lbl.passed{font-size:12px!important}
      body:has([data-journey-room]) [data-body] .name{font-size:27px!important}
      /* The star's own name waits until the ring that says the same has gone. */
      body:has([data-journey-mark]) [data-body*="/star:"] .name{visibility:hidden!important}`
        : "[data-nearby-name]{visibility:hidden!important}"}
      /* The player's own room fills the window too, so its ring lands where the picture puts the destination. */
      [data-journey-player] .room{position:fixed!important;inset:0!important}
      /* From the galaxy on the picture is the whole room's, let in through the square at first: the film has it whole from the start. */
      [data-journey-player] .layer{clip-path:none!important}
      .area-card,.camera-at{translate:-20000px 0!important}
      body:has([data-journey-room]) canvas{visibility:visible!important} body:has([data-journey-room]) [data-journey-player]{background:transparent!important}`,
  });
  await page.evaluate(() => globalThis.ssePictureTime.hold());
  const press = (sel) => page.evaluate((q) => document.querySelector(q).click(), sel);
  const wind = (ms) => page.evaluate((by) => globalThis.ssePictureTime.step(by), ms);
  // The journey opens on its strands (V9w8). These films go by the web's light unless --matter asks for the strands.
  const byLight = async () => {
    if (!(await page.locator("[data-journey-web-lens]").count())) return;
    await press("[data-journey-web-lens] label:first-of-type, [data-journey-web-lens] button:first-of-type");
    await page.waitForSelector("[data-journey-web-lens='light']", { timeout: 60000, state: "attached" });
  };
  if (!flag("--matter")) await byLight();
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
    // The last millisecond on its own: a view in space draws one step behind the journey's marks.
    await wind(1000 / fps - 1);
    await wind(1);
    const s = await page
      .evaluate(() => {
        const p = document.querySelector("[data-journey-player]");
        return p && { t: Number(p.getAttribute("data-journey-t") ?? "0"), rung: p.getAttribute("data-journey-rung"), width: document.querySelector("[data-journey-width]")?.textContent ?? "", meter_cd: document.querySelector("[data-meter-cd]")?.getAttribute("data-meter-cd") ?? undefined, go: document.querySelector("[data-journey-go]")?.textContent?.trim(), drawn: [...document.querySelectorAll("canvas")].filter((e) => e.checkVisibility()).map((e) => `${e.width}x${e.height}`).join(" "), done: p.hasAttribute("data-journey-done") };
      })
      .catch(() => null);
    if (!s) break;
    // Below the galaxy the picture is the app's own: it fills the window too.
    if (starter) {
      const room = await page.evaluate(() => document.querySelector("[data-journey-room]") !== null);
      // The app's own pictures are drawn as they can: each is given its time, so a still frame is never filmed twice.
      if (room && s.t >= from) (await wind(0), await page.waitForTimeout(roomMs));
    }
    if (s.t >= from && step % every === 0) {
      const file = `${String(report.frames++).padStart(5, "0")}.png`;
      await page.screenshot({ path: join(out, "frames", file) });
      records.push({ file, ...s });
      if (records.length % 20 === 0) log(records.length, s.t, s.rung, s.width);
    }
    if (s.done || s.t >= until) break;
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
