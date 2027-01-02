#!/usr/bin/env node
// Films a rocket leaving its pad at Cape Canaveral, picture by picture on held picture time (CLK4), as landing-film.mjs
// films a landing: the takeoff film with its own cuts, or one camera held all the way up. A record for people, never a
// test gate. Films go to project files, never the repo.
//
//   node scripts/trailer/takeoff-film.mjs --out DIR [--takes film,pad,track] [--stills 0.02,0.1,0.3] [--fps 60] [--every 1]
//        [--width 1920] [--height 1080] [--scale 2] [--rocket "Saturn V with"] [--pad apollo] [--hour 17] [--from-day 0] [--days 20] [--overhead 20] [--sky site|orbit] [--site LAT,LON]
//        [--craft DESIGN] [--from-u 0] [--to-u 1] [--quality full] [--gpu --channel chrome] [--base URL] [--ffmpeg PATH] [--keep] [--no-encode]
//
// Goes on day by day from the first one at --hour (campaign clock) until it is dry with cloud over at most --overhead
// percent of the sky above the pad, --days at most. The sky is
// the site's own weather's; --sky orbit lays the banks the world was drawn with from orbit. `--stills` holds the film at each moment and takes one picture there, before any take (0.2@pad: from that camera, held from then on); with no --takes, only those.
// `--craft starship-v3` films that craft coming down to its tower's arms in place of a rocket leaving; its cameras are the landing's.
// `--no-encode` keeps the pictures in DIR/<take>/ and makes no video, so a graphics card is not held while one is made.
// Writes DIR/<take>.mp4 with its sound (docs/film-sound.md), DIR/<take>.wav, DIR/<take>.json (each picture's `data-film-now`), DIR/still-<u>.jpg and DIR/report.json, which
// says how many points the 3D was drawn at (`drawn`): 3840x2160 at the sizes above. One page, closed at the end.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import "../../tests/ui/chart-first.mjs";
import { serve, startAt } from "../../tests/ui/harness.mjs";
import { go, more, view } from "../../tests/ui/nav.mjs";
import { FilmSound } from "./film-sound.mjs";
import { GPU_ARGS } from "./match-frame.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const arg = (k, d) => (flag(k) ? argv[argv.indexOf(k) + 1] : d);
const n = (k, d) => Number(arg(k, d));
const list = (k) => arg(k, "").split(",").filter(Boolean);
const out = resolve(arg("--out", join(tmpdir(), "takeoff-film")));
const [takes, stills] = [list("--takes"), list("--stills")];
const [fps, every, width, height, scale, hour, days, fromU, toU] = [n("--fps", 60), n("--every", 1), n("--width", 1920), n("--height", 1080), n("--scale", 2), n("--hour", 17), n("--days", 20), n("--from-u", 0), n("--to-u", 1)];
mkdirSync(out, { recursive: true });
const t0 = Date.now();
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(5), ...a);
const report = { at: new Date().toISOString(), fps: fps / every, width, height, scale, takes: {}, drawn: {}, quality: {}, errors: [] };
const S = "[data-surface]";

const packs = mkdtempSync(join(tmpdir(), "takeoff-"));
const pack = join(packs, "parts.json");
execFileSync(process.execPath, ["scripts/pack.mjs", "bundle", "store-packs/spaceflight-parts", pack], { stdio: "pipe" });
const server = arg("--base") ? null : await serve();
const browser = await chromium.launch({ headless: !flag("--headed"), ...(arg("--channel") ? { channel: arg("--channel") } : {}), args: flag("--gpu") ? GPU_ARGS : [] });
let page;
try {
  page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: scale })).newPage();
  page.on("pageerror", (e) => report.errors.push(e.message.split("\n")[0]));
  // Held (GOV3), or the picture is drawn at fewer points while it moves.
  if (flag("--gpu") || arg("--quality")) await page.addInitScript(([key, v]) => localStorage.setItem(key, v), ["sse4.render.quality", arg("--quality", "full")]);
  await startAt(page, arg("--base") ?? server.base, "sol");
  const earth = page.locator('.area-chart .body[aria-label^="Earth,"]').first();
  await earth.waitFor({ timeout: 120000 });
  await more(page, "Campaign…");
  const file = page.getByRole("dialog", { name: "Campaign" });
  await file.getByLabel("File", { exact: true }).setInputFiles(pack);
  await file.locator("[data-pack-check]").waitFor({ timeout: 120000 });
  await file.getByRole("button", { name: "Add it to this campaign" }).click();
  await file.getByText(/^Added\./).waitFor({ timeout: 120000 });
  await file.getByRole("button", { name: "Close", exact: true }).click();
  await earth.locator(".hit").click({ timeout: 60000 });
  await go(page, "surface");
  await page.locator(`${S} [data-site-map]`).waitFor({ timeout: 120000 });
  // Launch Complex 39A stands by the sea at 28.6084 N, 80.6043 W; the map itself is too coarse to press it.
  await page.evaluate((at) => (location.hash = `${location.hash.split("?")[0]}?site=${at}`), arg("--site", "28.6084,-80.6043"));
  await page.waitForSelector(`${S}:not([data-verdict=''])`, { timeout: 60000 });

  /** The app's own word that the ground, plants and sky are laid. */
  const settled = (ms = 60000) => page.evaluate((timeout_ms) => globalThis.sse?.settled?.("proper", { timeout_ms }), ms).catch((e) => log("not settled:", e.message.split("\n")[0]));
  // A dry day under broken cloud at most, by the clock's own steps.
  const says = async () => {
    const text = await page.locator("body").innerText();
    const of = (r) => (r.exec(text)?.[1] ?? "").replace(/\s+/g, " ").slice(0, 80);
    return { date: of(/(\d+ \w+ \d{4}, \d\d:\d\d)/), falling: of(/Falling\s+([^\n]+)/), cloud: of(/Cloud\s+([^\n]+)/), over: of(/Overhead\s+([^\n]+)/) };
  };
  /** The cloud map from orbit is laid well after the rest, and changes the sky: no sky is judged or filmed before it. */
  const skyLaid = async () => {
    // The day's weather is asked for first, and only then the map.
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => document.querySelector("[data-surface]")?.getAttribute("data-cloud-from") !== "laying", null, { timeout: 180000 });
  };
  const later = async (h) => {
    const unit = page.locator("select").filter({ hasText: "hour" }).last();
    await unit.selectOption({ label: (await unit.locator("option").allInnerTexts()).find((x) => /^hour/.test(x)) });
    const num = page.locator("input[type=number]:visible, input[inputmode]:visible").last();
    await num.fill(String(h));
    await num.press("Enter");
    await page.getByRole("button", { name: /^(›|.*[Ff]orward.*|.*later.*)$/ }).last().evaluate((e) => e.click());
    // The sky said is the last one worked out until the new date's is in: a busy page once read one day's for all of them.
    await page.waitForTimeout(1500);
    await settled(8000);
  };
  const at0 = /, (\d\d):/.exec((await says()).date);
  if (at0) await later(((((hour - Number(at0[1])) % 24) + 24) % 24 || 24) + 24 * n("--from-day", 0));
  /** Goes on day by day until it is dry, and `clear` too. */
  let day = 0;
  const till = async (clear) => {
    for (; ; day++) {
      let s = await says();
      // Drizzle too thin to see is dry: under a fiftieth of a millimetre a day.
      const mm = /([\d.]+)(?: × 10\S*)? (mm|m) a day/.exec(s.falling);
      const dry = !mm || mm[0].includes("×") || (mm[2] === "mm" && Number(mm[1]) < 0.02);
      if (dry && clear) await skyLaid(), (s = await says());
      log("day", day, s.date, "| falling", s.falling, "| cloud", s.cloud, "| overhead", s.over);
      report.day = s;
      if (day >= days || (dry && (!clear || clear(s)))) return;
      await later(24);
    }
  };
  await till();

  const craft = arg("--craft");
  if (craft) {
    const lander = page.locator(`${S} select[data-lander]`);
    await lander.locator(`option[value="design:${craft}"]`).waitFor({ state: "attached", timeout: 60000 });
    await lander.selectOption(`design:${craft}`);
    await page.locator("[data-caught]").waitFor({ timeout: 60000 });
    await page.waitForSelector(`${S}[data-verdict='landed']`, { timeout: 120000 });
  }
  await page.locator("[data-land]").click();
  await page.waitForSelector(`${S}[data-phase='flying'], ${S}[data-phase='down']`, { timeout: 120000 });
  if ((await page.locator(S).getAttribute("data-phase")) === "flying") await page.locator("[data-skip]").click();
  await page.waitForSelector(`${S}[data-phase='down']`, { timeout: 60000 });
  await view(page, "View style", "True", page.locator(S));
  // The cloud over the pad itself, which only True draws and says: the film looks up through it and down on it.
  // The orbit view's picture has a bank over the Cape on every day with cloud (its pattern stays where it is on a world).
  if (arg("--sky", "site") === "site") await page.locator(S).evaluate((e) => e.dispatchEvent(new CustomEvent("sse-film-sky", { detail: "site" })));
  await settled();
  await till((s) => !s.over || s.over.startsWith("open") || Number(/(\d+)/.exec(s.over)?.[1] ?? 100) <= n("--overhead", 20));
  if (!craft) {
    // Pressed on the page itself: a forest keeps a slow machine too busy for a mouse's press to be answered in time.
    await page.locator("[data-rockets-open]").waitFor({ timeout: 120000 });
    await page.evaluate(() => document.querySelector("[data-rockets-open]").click());
    await page.locator("[data-rocket-pick]").waitFor({ timeout: 120000 });
    await page.locator("[data-rocket-find]").fill(arg("--rocket", "Saturn V with"));
    await page.locator("[data-pad-pick]").selectOption(arg("--pad", "apollo"));
    await page.evaluate(() => document.querySelector("[data-rocket-stand]").click());
    await page.waitForSelector(`${S}[data-rocket='ready'][data-rocket-drawn]`, { timeout: 300000, state: "attached" });
    log("stands:", (report.says = await page.locator("[data-rocket-says]").innerText()));
  }

  // The picture alone, in a window of the film's size.
  await page.evaluate((shut) => {
    // Landing again is pressed on that panel.
    if (shut) document.querySelector("[data-info-panel] button.close")?.click();
    for (let e = document.querySelector("[data-surface] .picture")?.parentElement; e; e = e.parentElement)
      for (const [k, v] of [["contain", "none"], ["container-type", "normal"], ["transform", "none"], ["filter", "none"], ["backdrop-filter", "none"], ["will-change", "auto"], ["overflow", "visible"]]) e.style.setProperty(k, v, "important");
  }, !craft);
  await page.addStyleTag({
    content: `html,body{background:#000!important} body *{visibility:hidden!important}
        ${S} [data-speed-mark]{right:calc(var(--h) * 0.035)!important}
      ${S} .picture{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;z-index:9999!important}
      ${S} .picture canvas,${S} [data-speed-mark],${S} [data-speed-mark] *{visibility:visible!important}`,
  });
  await page.setViewportSize({ width, height });

  const press = (q) => page.evaluate((s) => document.querySelector(s).click(), q);
  const put = (q, v) => page.evaluate(([s, x]) => { const e = document.querySelector(s); e.value = x; e.dispatchEvent(new Event("input", { bubbles: true })); }, [q, String(v)]);
  const wind = (ms) => page.evaluate((by) => globalThis.ssePictureTime.step(by), ms);
  const now = () => page.evaluate((by_craft) => {
    const c = [...document.querySelectorAll("[data-surface] .picture canvas")].filter((e) => e.checkVisibility({ visibilityProperty: true })).sort((a, b) => b.width - a.width)[0];
    return { ...JSON.parse(document.querySelector("[data-surface]").getAttribute("data-film-now") ?? "{}"), phase: document.querySelector("[data-surface]").getAttribute(by_craft ? "data-phase" : "data-rocket"), canvas: c ? `${c.width}x${c.height}` : "none", quality: document.querySelector("[data-surface] canvas[data-quality]")?.getAttribute("data-quality") ?? "" };
  }, !!craft);
  const asked = `${width * scale}x${height * scale}`;
  const picture = async (path) => {
    await page.screenshot({ path, type: "jpeg", quality: 95, timeout: 180000 });
    const s = await now();
    report.drawn[s.canvas] = (report.drawn[s.canvas] ?? 0) + 1;
    report.quality[s.quality] = (report.quality[s.quality] ?? 0) + 1;
    // A film at less than its size is not worth the card's time: said at once, not found in the pictures afterwards.
    if (flag("--gpu") && s.canvas !== asked) throw new Error(`the picture is ${s.canvas}, not ${asked} (quality ${s.quality})`);
    return s;
  };
  /** From here on the picture's time moves only by steps, and the app holds its size and quality (true-run.ts `filmed`). */
  const hold = async () => {
    await page.evaluate(() => globalThis.ssePictureTime.hold());
    for (let i = 0; i < 2; i++) await wind(0);
  };
  const going = craft ? "flying" : "leaving";
  const of = craft ? { view: "data-film-view", at: "[data-film-at]", pace: "[data-film-pace]" } : { view: "data-takeoff-view", at: "[data-takeoff-at]", pace: "[data-takeoff-pace]" };
  const launch = async (camera) => {
    await page.evaluate(() => globalThis.ssePictureTime.release());
    await settled();
    if ((await page.locator(S).getAttribute(craft ? "data-phase" : "data-rocket")) !== going) {
      if (craft) await press("[data-take-off]"), await page.waitForSelector(`${S}[data-phase='choose']`, { state: "attached", timeout: 60000 });
      if (craft) await page.locator("[data-land]").waitFor({ state: "attached", timeout: 120000 });
      await press(craft ? "[data-land]" : "[data-rocket-launch]");
    }
    await page.waitForSelector(`${S}[${craft ? "data-phase" : "data-rocket"}='${going}']`, { state: "attached", timeout: 120000 });
    // Held while the sky is laid: on a slow machine the whole takeoff ran out first.
    await put(of.pace, 0);
    await skyLaid();
    // Its card has done its part, and takes room from the picture.
    if (craft) await page.evaluate(() => document.querySelector("[data-info-panel] button.close")?.click());
    await press(`[${of.view}="${camera}"]`);
    // --take N: 0, the cut made by hand, unless another is asked for (TV23).
    await page.evaluate((take) => { const n = document.querySelector("[data-film-take], [data-takeoff-take]"); if (n && n.value !== take) (n.value = take), n.dispatchEvent(new Event("change", { bubbles: true })); }, arg("--take") ?? "0");
  };

  await settled();
  await hold();
  // A craft stands beside its open card until it sets off, so its picture is not the film's size yet.
  if (!craft) log("before", JSON.stringify(await picture(join(out, "still-stands.jpg"))));
  if (stills.length) {
    await launch("film");
    await put(of.pace, 0);
    for (const still of stills) {
      const [u, camera] = still.split("@");
      if (camera) await press(`[${of.view}="${camera}"]`);
      await put(of.at, u);
      await page.waitForTimeout(500);
      await settled();
      await hold();
      const s = await picture(join(out, `still-${still}.jpg`));
      await page.evaluate(() => globalThis.ssePictureTime.release());
      log("still", u, await page.locator(S).getAttribute("data-cloud-from"), s.shot, `${s.t_s?.toFixed(1)} s`, `${Math.round(s.altitude_m ?? -1)} m`, s.canvas, s.quality);
    }
  }
  for (const take of takes) {
    const dir = join(out, take);
    mkdirSync(dir, { recursive: true });
    await launch(take);
    await put(of.pace, 0);
    await put(of.at, fromU);
    await page.waitForTimeout(500);
    await settled();
    await hold();
    await put(of.pace, 1);
    await wind(0);
    const records = [];
    const sound = new FilmSound(page);
    for (let k = 0; k < (300 * fps) / every; k++) {
      if (k) await wind((1000 / fps) * every);
      const s = await now();
      if (s.phase !== going || s.u >= toU) break;
      // Drawn again with no time gone: the picture on the canvas can be one step behind.
      await wind(0);
      const name = `${String(k).padStart(5, "0")}.jpg`;
      records.push({ file: name, ...(await picture(join(dir, name))) });
      await sound.take((k * every) / fps);
      if (k % 100 === 0) log(take, k, "u", s.u?.toFixed(3), s.shot, `${Math.round(s.altitude_m ?? -1)} m`, s.canvas, s.quality);
    }
    writeFileSync(join(out, `${take}.json`), JSON.stringify(records));
    report.takes[take] = records.length;
    log(take, records.length, "pictures");
    const length_s = (records.length * every) / fps;
    if (flag("--no-encode")) {
      sound.save(join(out, take), length_s);
      continue;
    }
    execFileSync(arg("--ffmpeg", "ffmpeg"), ["-y", "-loglevel", "error", "-framerate", String(fps / every), "-i", join(dir, "%05d.jpg"), "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", join(out, `${take}.mp4`)]);
    sound.save(join(out, take), length_s, join(out, `${take}.mp4`), arg("--ffmpeg", "ffmpeg"));
    if (!flag("--keep")) rmSync(dir, { recursive: true });
  }
} catch (e) {
  report.errors.push(`script: ${e.message.split("\n").slice(0, 3).join(" ")}`);
  await page?.screenshot({ path: join(out, "failed.jpg"), type: "jpeg" }).catch(() => {});
} finally {
  await browser.close();
  server?.kill();
  rmSync(packs, { recursive: true, force: true });
}
report.seconds = Math.round((Date.now() - t0) / 1000);
writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2));
log(JSON.stringify(report));
process.exit(report.errors.length ? 1 : 0);
