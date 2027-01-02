#!/usr/bin/env node
// Films the drop on Samsa VI (Another Bug Hunt pack) picture by picture on held picture time (CLK4): the landing film
// with its own cuts, or one camera held all the way down, and stills held at the hottest moment for the infrared
// overlay. A record for people, never a test gate. Films go to project files, never the repo.
//
//   node scripts/trailer/landing-film.mjs --out DIR [--takes film,outside,window,chase,above,ground] [--fps 60]
//        [--width 1920] [--height 1080] [--scale 1] [--later-h 18.5] [--gpu --channel chrome] [--base URL]
//        [--heat-s 4] [--tail-s 3] [--every 1] [--from-u 0] [--to-u 1] [--draw-ms 0] [--storm-min 10] [--quality full] [--scan 0] [--no-encode] [--at U,U,U] [--storm-at S] [--alert U,U]
//
// Lightning: flashes are keyed draws from the kernel's rate at the place, the same on every screen. Nothing is added
// here: the start is slid by up to --storm-min minutes to a moment when some fall while the camera can see them. Every
// take of one run has the same start; report.json and the log name it, and `--storm-at` with that number films another
// run in the same minute of the storm, so the two cut together.
// `--alert 0.9,0.97`: the game master calls a red alert on the ship's screen at the first share of the film and calls it off at
// the second.
// `--tubes green-red,amber-ice:vector,#6FA8FF:tube:0.8`: with --at, each look in turn of the campaign's old screens (a pair, #one colour
// or #first/#second, then tube, vector or colour-vector, then the CRT level), as DIR/look/TAKE-U-LOOK.jpg.
// Without --at, the one look the whole film is made in: `--tubes green-red:colour-vector`.
// `--take N`: which cut of the film (TV23): 0 by hand, as the films were made, if left out; 1 by the campaign's rules.
// `--every N` takes one picture in N, 100 at most (a quick look). Writes DIR/<take>/00000.jpg..., DIR/<take>.json (each picture's
// `data-film-now`: height, speed, heat, face temperature, camera and craft), DIR/<take>.mp4 and DIR/report.json.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import "../../tests/ui/chart-first.mjs";
import { flashesBetween } from "../../packages/ui-contract/src/flash.ts";
import { startAt } from "../../tests/ui/harness.mjs";
import { go, more, view } from "../../tests/ui/nav.mjs";
import { FilmSound } from "./film-sound.mjs";
import { GPU_ARGS } from "./match-frame.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const flag = (k) => argv.includes(k);
const n = (k, d) => Number(arg(k, d));
const out = resolve(arg("--out", "/tmp/landing-film"));
const takes = arg("--takes", "film,outside,window,chase,above,ground").split(",").filter(Boolean);
const [fps, width, height, scale, laterH, heatS, tailS, every, fromU, toU, drawMs, stormMin, scanH] = [n("--fps", 60), n("--width", 1920), n("--height", 1080), n("--scale", 1), n("--later-h", 18.5), n("--heat-s", 4), n("--tail-s", 3), n("--every", 1), n("--from-u", 0), n("--to-u", 1), n("--draw-ms", 0), n("--storm-min", 10), n("--scan", 0)];
mkdirSync(out, { recursive: true });
const t0 = Date.now();
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(4), ...a);

const port = 9600 + Math.floor(Math.random() * 90);
const server = arg("--base") ? null : spawn(process.execPath, ["scripts/serve.mjs", arg("--dist", "packages/shell/dist"), String(port)], { stdio: "ignore" });
if (server) await new Promise((r) => setTimeout(r, 1500));
const browser = await chromium.launch({ headless: !flag("--headed"), ...(arg("--channel") ? { channel: arg("--channel") } : {}), args: flag("--gpu") ? GPU_ARGS : [] });
const report = { at: new Date().toISOString(), fps, width, height, scale, laterH, takes: {}, errors: [] };
const surface = "[data-surface]";
let page;
try {
  page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: scale })).newPage();
  page.on("pageerror", (e) => report.errors.push(e.message.split("\n")[0]));
  // A chosen quality is held (GOV3); Auto would let the picture drop to Light, with no trees, while the ground loads.
  if (flag("--gpu") || arg("--quality")) await page.addInitScript(([key, v]) => localStorage.setItem(key, v), ["sse4.render.quality", arg("--quality", "full")]);
  await startAt(page, arg("--base") ?? `http://localhost:${port}/`);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  for (const pack of ["starship-parts", "mothership-ships", "another-bug-hunt"]) {
    await more(page, "Campaign…");
    const od = page.getByRole("dialog", { name: "Campaign" });
    await od.getByLabel("File", { exact: true }).setInputFiles(`store-packs/${pack}/pack.json`);
    await od.locator("[data-pack-check]").waitFor({ timeout: 120000 });
    await od.getByRole("button", { name: "Add it to this campaign" }).click();
    await od.getByText(/^Added\./).waitFor({ timeout: 120000 });
    await od.getByRole("button", { name: "Close", exact: true }).click();
  }
  await go(page, "system");
  await more(page, "Make a system");
  await page.getByRole("dialog", { name: "Make a system" }).locator('[data-pack-system="samsa"]').click();
  await page.locator('.area-chart .body[aria-label^="Samsa VI,"], .area-chart .body[aria-label="Samsa VI"]').first().locator(".hit").click({ timeout: 60000 });
  await go(page, "surface");
  await page.locator(`${surface} [data-site-map]`).waitFor({ timeout: 60000 });
  await page.locator("[data-find-setting]").click();
  await page.locator("[data-found-place]").waitFor({ timeout: 180000 });
  log("place", (await page.locator("[data-found-place]").innerText()).replace(/\s+/g, " ").slice(0, 200));
  await page.locator("[data-before-storm]").click();
  await page.locator("[data-put-at-site]").click();
  const form = page.locator("[data-add-construct]");
  await form.locator('[data-construct-group="fan.another-bug-hunt.samsa-vi-sites"]').click({ timeout: 60000 });
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 180000 });
  await page.waitForSelector(`${surface}[data-deck]:not([data-deck=''])`, { timeout: 180000 });
  // On to the storm overhead, by the clock's own steps.
  const unit = page.locator("select").filter({ hasText: "hour" }).last();
  await unit.selectOption({ label: (await unit.locator("option").allInnerTexts()).find((x) => /^hour/.test(x)) });
  const num = page.locator("input[type=number]:visible, input[inputmode]:visible").last();
  const later = async (h) => {
    await num.fill(String(h));
    await num.press("Enter");
    await page.getByRole("button", { name: /^(›|.*[Ff]orward.*|.*later.*)$/ }).last().click({ timeout: 10000 });
    await page.waitForTimeout(8000);
  };
  // --scan N: says what the place is like every two hours from +20 to +N, and films nothing: for choosing --later-h.
  if (scanH) await later(18);
  for (let h = 20; h <= scanH; h += 2) {
    await later(2);
    const text = await page.locator("body").innerText();
    const say = (r) => (r.exec(text)?.[1] ?? "").replace(/\s+/g, " ").slice(0, 90);
    log(`+${h} h`, say(/(Year \d+, day \d+, \d\d:\d\d)/), "| local", await page.evaluate(() => document.querySelector("[data-local-time]")?.textContent ?? ""), "| falling", say(/Falling\s+([^\n]+)/), "| lightning", say(/Lightning\s+([^\n]+)/), "| wind", say(/Wind\s+([^\n]+)/));
  }
  if (scanH) throw new Error("scanned only");
  await later(laterH);
  await view(page, "View style", "True", page.locator(surface));
  await page.waitForFunction(() => document.querySelector("[data-surface] [data-lander]")?.value?.startsWith("design:"), null, { timeout: 60000 });
  // --ship ID: another ship flies it (any design the page offers to land).
  if (arg("--ship")) {
    const lander = page.locator("[data-surface] select[data-lander]");
    log("ships", (await lander.locator("option").evaluateAll((all) => all.map((o) => o.value))).join(" "));
    await lander.selectOption(`design:${arg("--ship")}`);
  }
  await page.waitForTimeout(3000);
  log("date", /(Year \d+, day \d+, \d\d:\d\d)/.exec(await page.locator("body").innerText())?.[1], "| local", await page.evaluate(() => document.querySelector("[data-local-time]")?.textContent ?? ""));
  await page.screenshot({ path: join(out, "before.jpg"), type: "jpeg", quality: 90 });

  const now = () => page.evaluate(() => {
    const s = JSON.parse(document.querySelector("[data-surface]")?.getAttribute("data-film-now") ?? "null");
    return s && { ...s, quality: document.querySelector("[data-surface] canvas[data-quality]")?.getAttribute("data-quality") ?? null };
  });
  const wind = (ms) => page.evaluate((by) => globalThis.ssePictureTime.step(by), ms);
  const at = async (u) => {
    await page.evaluate((v) => {
      const e = document.querySelector("[data-film-at]");
      e.value = v;
      e.dispatchEvent(new Event("input", { bubbles: true }));
    }, u);
    for (let i = 0; i < 3; i++) (await wind(0), await page.waitForTimeout(100));
  };
  /** Waits for the picture asked for: it is not the one before (`old`), and it has stopped changing. Its first shaders can
   * take seconds to build, and until then the canvas keeps the picture it had. */
  const settled = async (what, old = null) => {
    let last = null;
    for (const until = Date.now() + 90000; Date.now() < until; ) {
      await wind(0);
      await page.waitForTimeout(150);
      const shot = await page.screenshot({ type: "jpeg", quality: 60 });
      if (last?.equals(shot) && !(old && old.equals(shot))) return shot;
      last = shot;
    }
    log("never settled:", what);
    report.errors.push(`never settled: ${what}`);
    return last;
  };
  // A camera held all the way down follows her at true speed (13 minutes): every take runs at the film's own speeds, so they cut together.
  // --take N: 0, the cut made by hand, unless another is asked for (TV23).
  const pick = (id) => page.evaluate(async ([v, take]) => { document.querySelector(`[data-film-view="${v}"]`).click(); await new Promise((r) => setTimeout(r, 0)); const n = document.querySelector("[data-film-take]"); if (n && n.value !== take) (n.value = take), n.dispatchEvent(new Event("change", { bubbles: true })); const e = document.querySelector("[data-film-pace]"); e.value = 1; e.dispatchEvent(new Event("input", { bubbles: true })); }, [id, arg("--take") ?? "0"]);
  // --alert U,U: called and called off as the game master does it, by the button beside the ship's screen.
  const [alertFrom, alertTo] = (arg("--alert") ?? "-1").split(",").map(Number);
  const alertAt = (u) => (alertFrom >= 0 ? page.evaluate((want) => { const b = document.querySelector("[data-call-alert]"); if (b && (b.getAttribute("aria-pressed") === "true") !== want) b.click(); }, u >= alertFrom && u < (alertTo || 1)) : null);
  // The picture alone: its canvas and the ship's own screen fill the window.
  let sheet = null;
  // The campaign's old screens, set where the game master sets them: the page is shown again while it is done.
  const tube = async (look) => {
    const [ink, kind = "tube", level = "0.5"] = look.split(":");
    await sheet.evaluate((e) => void (e.sheet.disabled = true));
    await more(page, "Campaign…");
    const box = page.locator("[data-old-screens]");
    await box.getByRole("button", { name: { tube: "Tube", vector: "Vector", "colour-vector": "Colour vector" }[kind], exact: true }).click();
    const set = (sel, v) => box.locator(sel).evaluate((e, to) => ((e.value = to), e.dispatchEvent(new Event("input", { bubbles: true }))), v);
    if (ink.startsWith("#")) {
      const [first, second] = ink.toLowerCase().split("/");
      await box.locator("[data-tube-two]").setChecked(!!second);
      await set("[data-tube-ink]", first);
      if (second) await set("[data-tube-second]", second);
    }
    else await box.locator(`[data-tube-pair="${ink}"]`).click();
    await set("[data-tube-level]", level);
    if (flag("--show-setting")) await page.getByRole("dialog", { name: "Campaign" }).screenshot({ path: join(out, "look", `setting-${look.replace(/[#:/]/g, "-")}.png`) });
    await page.getByRole("dialog", { name: "Campaign" }).getByRole("button", { name: "Close", exact: true }).click();
    await sheet.evaluate((e) => void (e.sheet.disabled = false));
  };
  const bare = async () => {
    // A page part that holds its own layout would keep the picture to its own size.
    await page.evaluate(() => {
      for (let e = document.querySelector("[data-surface] .picture")?.parentElement; e; e = e.parentElement)
        for (const [k, v] of [["contain", "none"], ["container-type", "normal"], ["transform", "none"], ["filter", "none"], ["backdrop-filter", "none"], ["will-change", "auto"], ["overflow", "visible"]]) e.style.setProperty(k, v, "important");
    });
    sheet = await page.addStyleTag({
      content: `html,body{background:#000!important} body *{visibility:hidden!important}
        ${surface} [data-speed-mark]{right:calc(var(--h) * 0.035)!important}
        ${surface} .picture{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;z-index:9999!important}
        ${surface} .picture canvas,${surface} [data-speed-mark],${surface} [data-speed-mark] *,${surface} [data-film-screen],${surface} [data-film-screen] *,${surface} [data-landing-display],${surface} [data-landing-display] *,${surface} [data-falling],${surface} [data-falling] *{visibility:visible!important}`,
    });
  };
  const picture = async (file) => {
    if (drawMs) await page.waitForTimeout(drawMs);
    await page.screenshot({ path: file, type: "jpeg", quality: 95 });
  };
  // --no-encode: the pictures alone, so a turn at the graphics card is not held while they are made into a film.
  const encode = (name) => {
    if (flag("--no-encode")) return;
    try {
      execFileSync(arg("--ffmpeg", "ffmpeg"), ["-y", "-loglevel", "error", "-framerate", String(fps / every), "-i", join(out, name, "%05d.jpg"), "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", join(out, `${name}.mp4`)]);
    } catch (e) {
      report.errors.push(`no video of ${name}: ${e.message.split("\n")[0]}`);
    }
  };

  const press = (sel) => page.evaluate((q) => document.querySelector(q).click(), sel);
  const phase = () => page.locator(surface).getAttribute("data-phase");
  const card = (open) =>
    page.evaluate((want) => {
      const shown = document.querySelector("[data-info-panel]");
      if (want !== !!shown) (want ? document.querySelector("[data-panel-tab]") : document.querySelector("[data-info-panel] button.close"))?.click();
    }, open);
  // Down already: back up, and the same landing again.
  const launch = async () => {
    if ((await phase()) === "flying") return;
    await page.evaluate(() => globalThis.ssePictureTime.release());
    if ((await phase()) === "down") (await press("[data-take-off]"), await page.waitForTimeout(1500));
    await card(true);
    await page.waitForFunction(() => !document.querySelector("[data-land]")?.disabled, null, { timeout: 60000 });
    await page.waitForTimeout(500);
    await press("[data-land]");
    await page.waitForSelector(`${surface}[data-phase='flying']`, { timeout: 120000, state: "attached" });
    // The card beside the picture keeps room for itself: closed, the picture has the whole window.
    await card(false);
    await page.evaluate(() => globalThis.ssePictureTime.hold());
    // The flight begins before the detailed ground is read (some ten seconds), and nothing grows until it is laid.
    const there = () => page.evaluate(() => Number(document.querySelector("[data-surface]").dataset.groundLevels) > 0);
    for (const until = Date.now() + 60000; !(await there()); await wind(0), await page.waitForTimeout(250)) if (Date.now() > until) return void report.errors.push("the detailed ground never came");
  };
  await launch();
  await bare();
  if (arg("--tubes") && !arg("--at")) await tube(arg("--tubes"));
  // The choices are made at a desk's size; the film has its own.
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(1000);
  await wind(0);
  const fills = await page.evaluate(() => [...document.querySelectorAll("[data-surface] .picture, [data-surface] .picture canvas")].map((e) => [e.tagName, e.className, ...["x", "y", "width", "height"].map((k) => Math.round(e.getBoundingClientRect()[k]))].join(" ")));
  // One canvas pixel to one of the film's: a window at scale 1, or the picture is enlarged.
  log("picture", fills.join(" | "), "| drawn", await page.evaluate(() => [...document.querySelectorAll("[data-surface] .picture canvas")].map((c) => `${c.width} x ${c.height}`).join(", ")));

  // --at 0.2,0.55: a look at those moments of each take and nothing else, as DIR/look/TAKE-U.jpg.
  if (arg("--at")) {
    mkdirSync(join(out, "look"), { recursive: true });
    let seen = null;
    for (const take of takes) {
      await launch();
      await pick(take);
      for (const look of (arg("--tubes") ?? "").split(",")) for (const u of arg("--at").split(",").map(Number)) {
        if (look) await tube(look);
        await at(u);
        await alertAt(u);
        // The ground sharpens for this eye first: half laid, a pad and what lands on it stand at different heights.
        for (const until = Date.now() + 60000; Date.now() < until && (await page.evaluate(() => !!document.querySelector("[data-surface][data-ground-laying]"))); await page.waitForTimeout(250)) await wind(0);
        seen = await settled(`${take} at ${u} ${look}`, seen);
        await picture(join(out, "look", `${take}-${u.toFixed(3)}${look && `-${look.replace(/[#:/]/g, "-")}`}.jpg`));
        const s = await now();
        (report.looks ??= []).push({ take, look, ...s });
        log(take, u, "height", Math.round(s.altitude_m), "m", s.camera, "exposure", s.exposure?.toFixed(3), s.quality);
      }
    }
    throw new Error("looked only");
  }

  // Every second of the film: the share of the flight it shows and the height there.
  await pick("film");
  await at(0);
  const first = await now();
  const flightS = first.film_s;
  const heights = [];
  for (let i = 0; i < 50; i++) (await at(i / 50), heights.push(await now()));
  const hottest = heights.reduce((a, b) => (b.heat_w_cm2 > a.heat_w_cm2 ? b : a));
  log("hottest", hottest.heat_w_cm2.toFixed(1), "W/cm2 at", (hottest.altitude_m / 1000).toFixed(1), "km, u", hottest.u);
  // A flash counts where the camera is near or under the cloud: from the shot that goes into it, to the ground.
  const lowFrom = heights.findIndex((x) => x.altitude_m < 15000) * 0.02 * flightS;
  let slide = 0;
  const stormAt = arg("--storm-at") ? n("--storm-at") : null;
  if (stormAt !== null && stormAt < first.flash_s) throw new Error(`the storm is at ${first.flash_s.toFixed(1)} s already, past --storm-at ${stormAt}`);
  if (first.lightning) {
    const from = first.flash_s;
    const all = flashesBetween(first.lightning, from, Math.max(from + stormMin * 60, stormAt ?? 0) + flightS);
    const near = (f) => 1 / (1 + (Math.hypot(f.x, f.y) / 8000) ** 2);
    let best = -1;
    if (stormAt !== null) slide = stormAt - from;
    else for (let k = 0; k <= stormMin * 60; k++) {
      const score = all.reduce((sum, f) => (f.at_s - from > k + lowFrom + 1 && f.at_s - from < k + flightS - 1 ? sum + near(f) : sum), 0);
      if (score > best + 1e-9) ((best = score), (slide = k));
    }
    report.lightning = { storm_at_s: +(from + slide).toFixed(3), slid_s: slide, flashes: all.filter((f) => f.at_s - from >= slide && f.at_s - from < slide + flightS).map((f) => ({ film_s: +(f.at_s - from - slide).toFixed(2), km: +(Math.hypot(f.x, f.y) / 1000).toFixed(1), x_m: Math.round(f.x), y_m: Math.round(f.y), size_km: +(f.size_m / 1000).toFixed(1) })) };
    log("lightning", JSON.stringify(report.lightning));
  } else report.errors.push("no lightning at this place and time");

  // Each take starts from the same moment, so the same flashes fall at the same seconds in every one and they cut together.
  const start = (await page.evaluate(() => globalThis.ssePictureTime.now())) + slide * 1000;
  for (const take of takes) {
    mkdirSync(join(out, take), { recursive: true });
    await launch();
    await at(0);
    await pick(take);
    // Everything this camera meets is built before the first picture counts: a shader still building would leave a picture old.
    // In whole steps: tenths added up fall just short of 1, and one step more put her on the ground, where there is no film to wind.
    for (let i = 0, old = null; i < Math.round((toU - fromU) * 1000) / 100; i++) {
      const u = fromU + i / 10;
      await at(u);
      old = await settled(`${take} at ${u.toFixed(1)}`, old);
    }
    await page.evaluate((ms) => globalThis.ssePictureTime.hold(ms), start + fromU * flightS * 1000);
    // The jump in time is let go by before the flight is set to its start, or it would be played.
    for (let i = 0; i < 2; i++) await wind(0);
    await at(fromU);
    await settled(`${take}'s start`);
    const records = [];
    let after = 0;
    const sound = new FilmSound(page);
    for (let i = 0, k = 0; i < (flightS * fps * 1.3) / every; i++) {
      if (i) await wind((1000 / fps) * every);
      // Down: a few seconds more, the first of them on the same camera, the rest from the ground with no figures of the flight.
      const s = await now();
      if (!s || s.u >= 1 ? ++after > (tailS * fps) / every : s.u >= toU) break;
      if (s) await alertAt(s.u);
      // Drawn again with no time gone: the picture on the canvas can be one step behind.
      await wind(0);
      // And until the ground round the camera is all laid, so that every take of a moment shows the same trees.
      for (let w = 0; w < 60 && (await page.evaluate(() => !!document.querySelector("[data-surface][data-ground-laying]"))); w++) await wind(0);
      const file = `${String(k++).padStart(5, "0")}.jpg`;
      await picture(join(out, take, file));
      records.push({ file, ...s, ...((await page.evaluate(() => !!document.querySelector("[data-red-alert]"))) ? { alert: true } : {}) });
      await sound.take(((k - 1) * every) / fps);
      if (s && k % 100 === 0) log(take, k, "u", s.u.toFixed(3), (s.altitude_m / 1000).toFixed(1), "km", s.camera, s.quality);
    }
    writeFileSync(join(out, `${take}.json`), JSON.stringify(records));
    report.takes[take] = records.length;
    log(take, records.length, "pictures");
    encode(take);
    const video = join(out, `${take}.mp4`);
    sound.save(join(out, take), (records.length * every) / fps, existsSync(video) ? video : undefined, arg("--ffmpeg", "ffmpeg"));
  }
  // The hottest moment with the flight stopped there: only the fire and the lamps move.
  if (heatS > 0) {
    await launch();
    mkdirSync(join(out, "heat"), { recursive: true });
    await pick("outside");
    await page.evaluate(() => {
      const e = document.querySelector("[data-film-pace]");
      e.value = 0;
      e.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await at(hottest.u);
    await settled("the hottest moment");
    const records = [];
    for (let i = 0; i < heatS * fps; i += every) {
      await wind((1000 / fps) * every);
      const file = `${String(records.length).padStart(5, "0")}.jpg`;
      await picture(join(out, "heat", file));
      records.push({ file, ...(await now()) });
    }
    writeFileSync(join(out, "heat.json"), JSON.stringify(records));
    report.takes.heat = records.length;
    encode("heat");
  }
} catch (e) {
  report.errors.push(`script: ${e.message.split("\n").slice(0, 3).join(" ")}`);
  await page?.screenshot({ path: join(out, "fail.jpg"), type: "jpeg" }).catch(() => {});
}
report.seconds = Math.round((Date.now() - t0) / 1000);
writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2));
log(JSON.stringify(report));
await browser.close();
server?.kill();
process.exit(report.errors.length ? 1 : 0);
