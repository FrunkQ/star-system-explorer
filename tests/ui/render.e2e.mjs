// R1 in a real browser, against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/render.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// The Body globe is a render recipe. For adopted Earth it checks that:
//  - True colour draws the air from the kernel's facts (pressure, temperature,
//    gravity, gas mix) and says so, on gpu-high and on the canvas;
//  - the recipe runs on every tier it declares (GPU, 2D canvas, words), and
//    the GPU and canvas tiers draw the same colours from the same numbers;
//  - a recipe without the tier in use hands over to one of its family, and says so;
//  - drawing never changes the state hash;
//  - on an emulated low-end phone (Playwright's Moto G4 with Chromium's CPU
//    slowed 4x, as Lighthouse does for mobile; not a real phone) the governor
//    steps quality down until frames fit the budget, and the badge says so.
import { keepGlobe } from "./chart-first.mjs";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { go, more, openCard, view } from "./nav.mjs";
import { chromium, firefox, webkit, devices, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
import { TRUE } from "./true.mjs";
keepGlobe();

const { screens, engines } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);
const pixelsOf = async (page, loc) => {
  const b64 = (await loc.screenshot()).toString("base64");
  return page.evaluate(async (b) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    // Mean colour of a small square at the centre and one off-centre, to be robust to a pixel's offset.
    const mean = (fx, fy) => {
      const s = Math.max(2, Math.round(img.width / 40));
      const d = g.getImageData(Math.round(img.width * fx) - s, Math.round(img.height * fy) - s, 2 * s, 2 * s).data;
      const m = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += d[i + k];
      return m.map((x) => Math.round(x / (d.length / 4)));
    };
    // A 5 by 5 grid over the disc, for a change anywhere on the face (the face's centre longitude varies: the globe
    // opens facing the largest storm).
    const grid = [];
    for (let j = 1; j <= 5; j++) for (let i = 1; i <= 5; i++) grid.push(mean(0.2 + 0.1 * i, 0.2 + 0.1 * j));
    return { centre: mean(0.5, 0.5), upper: mean(0.4, 0.35), corner: mean(0.03, 0.03), grid };
  }, b64);
};

async function openEarth(page) {
  await startAt(page, base);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
  const hash = await page.locator("[data-state-hash]").first().getAttribute("data-state-hash");
  await more(page, "Make a system");
  const dlg = page.getByRole("dialog", { name: "Make a system" });
  await dlg.getByRole("tab", { name: "Import a V3 save" }).click();
  await dlg.getByRole("button", { name: "Try a sample save" }).click();
  await dlg.getByLabel("Import report").waitFor({ timeout: 8000 });
  await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
  const earth = page.locator('.area-chart .body[aria-label^="Earth"]').first();
  await earth.waitFor({ timeout: 15000 });
  await earth.locator(".hit").click();
  await go(page, "body");
  await page.waitForSelector("[data-body] [data-tier]:not([data-tier='']):not([data-frames='0'])", { timeout: 30000 });
  return { hash: await page.locator("[data-state-hash]").first().getAttribute("data-state-hash"), before: hash };
}

const globe = (p) => p.locator("[data-body] [data-tier]");
async function drawOn(page, tier) {
  await openCard(page); // on a phone the card waits behind its name (UF5)
  const sel = page.getByLabel("Draw on");
  if (!(await sel.isVisible().catch(() => false))) await page.locator("[data-badge]").click();
  await sel.selectOption(tier);
}
/** The world's marks (places, zones, currents, storms) off the globe by their own switches: this test reads the globe's colours. */
async function marksOff(page) {
  const marks = page.locator('[data-planet-map="globe"]');
  for (const o of ["places", "zones", "currents", "storms"]) {
    const b = marks.locator(`[data-overlay="${o}"]`); // each comes with its own reading of the world
    await b.waitFor({ timeout: 30000 });
    if ((await b.getAttribute("aria-pressed")) === "true") await b.click();
  }
  await page.waitForFunction(() => document.querySelector('[data-planet-map="globe"]')?.getAttribute("data-overlays") === "", null, { timeout: 5000 }).catch(() => {});
  assert.equal(await marks.getAttribute("data-overlays"), "", "no marks on the globe");
}
async function useRecipe(page, id) {
  await page.getByLabel("Recipe").selectOption(id);
}

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    collectErrors(gm, errors);
    const { hash } = await openEarth(gm);
    await marksOff(gm);
    const auto = { tier: await globe(gm).getAttribute("data-tier"), backend: await globe(gm).getAttribute("data-backend") };

    // Every tier Survey relief declares.
    // What the globe said and what it drew on, each time either changed: printed when a tier is not the one drawn.
    await gm.evaluate(() => {
      const seen = (window.__tiers = []);
      const look = () => {
        const el = document.querySelector("[data-body] [data-tier]");
        const now = el ? `says ${el.dataset.tier || "nothing"} (${el.dataset.backend || "no backend"}), drawn on ${[...el.querySelectorAll("canvas[data-surface]")].map((c) => c.dataset.surface).join("+") || "no canvas"}` : "no globe";
        if (seen.at(-1)?.now !== now) seen.push({ at: Math.round(performance.now()), now });
        requestAnimationFrame(look);
      };
      look();
    });
    const told = async () => `\n${(await gm.evaluate(() => window.__tiers)).map((x) => `  ${x.at} ms  ${x.now}`).join("\n")}`;
    const colours = {};
    for (const t of ["gpu-basic", "canvas", "text"]) {
      await drawOn(gm, t);
      // A device with no GPU may stand in with the canvas; the PC may not, and its canvas would be the page's old tier.
      await gm
        .waitForFunction(({ t, standIn }) => {
          const el = document.querySelector("[data-body] [data-tier]");
          return el && (el.getAttribute("data-tier") === t || (standIn && el.getAttribute("data-tier") === "canvas")) && Number(el.getAttribute("data-frames")) > 0;
        }, { t, standIn: t === "gpu-basic" && !TRUE }, { timeout: 15000 })
        .catch(async () => assert.fail(`${t}: asked for and never drawn:${await told()}`));
      // The new canvas is in place a moment before its first frame says so: read the tier once the two agree.
      await gm
        .waitForFunction(() => {
          const el = document.querySelector("[data-body] [data-tier]");
          const on = { "gpu-basic": "gpu", "gpu-high": "gpu", "gpu-ultra": "gpu", canvas: "canvas" }[el?.getAttribute("data-tier")];
          return !!el && (el.querySelector("canvas[data-surface]")?.getAttribute("data-surface") ?? undefined) === on;
        }, null, { timeout: 15000 })
        .catch(async () => assert.fail(`${t}: the globe never draws on what it says:${await told()}`));
      await gm.waitForTimeout(400);
      const got = await globe(gm).getAttribute("data-tier");
      if (TRUE) assert.equal(got, t, `the PC has a real GPU, so each tier asked for is the one drawn:${await told()}`);
      if (t === "text") {
        const words = await gm.locator("[data-narration]").innerText();
        assert.match(words, /^Earth \(sample\), the face centred on 30° N, \d+° [EW]: \d+% under water/);
        assert.equal(await gm.locator("[data-body] [data-tier] canvas").count(), 0, "words only: no canvas");
      } else {
        assert.equal(await gm.locator(`[data-body] [data-tier] canvas[data-surface="${got === "gpu-basic" ? "gpu" : "canvas"}"]`).count(), 1, `${got}: one canvas, of its own kind:${await told()}`);
        colours[got] = await pixelsOf(gm, globe(gm));
        assert.notDeepEqual(colours[got].centre, colours[got].corner, `${got}: the globe is drawn`);
      }
      await shot(gm, `render-${t}-${name}`);
    }
    let parity = "GPU tier not available here";
    if (colours["gpu-basic"] && colours.canvas) {
      const d = ["centre", "upper"].flatMap((k) => colours["gpu-basic"][k].map((v, i) => Math.abs(v - colours.canvas[k][i])));
      parity = `max channel difference ${Math.max(...d)}`;
      assert.ok(Math.max(...d) <= 28, `GPU and canvas draw the same colours: ${JSON.stringify(colours)}`);
    }

    // A recipe with no GPU form hands over to its family, and says so.
    await drawOn(gm, "gpu-basic");
    await useRecipe(gm, "survey-contours");
    await gm.waitForTimeout(500);
    if ((await globe(gm).getAttribute("data-tier")) === "gpu-basic") {
      assert.equal(await globe(gm).getAttribute("data-recipe"), "survey-relief");
      assert.match(await gm.locator("[data-badge-detail]").innerText(), /Contour survey has no gpu-basic form, so Survey relief stands in/);
    }
    await drawOn(gm, "canvas");
    await gm.waitForFunction(() => document.querySelector("[data-body] [data-tier]")?.getAttribute("data-recipe") === "survey-contours", null, { timeout: 10000 });
    await gm.waitForTimeout(300);
    await shot(gm, `render-contours-${name}`);
    // R3: take a photograph (the still tier off screen, frames averaged), kept on this device.
    const takePhoto = async (page, label) => {
      const t0 = Date.now();
      // The badge above updates its frame time as it draws, which can nudge the layout; press the button directly.
      await page.locator("[data-take-photo]").evaluate((b) => b.click());
      await page.locator("[data-photo-note]").waitFor({ timeout: 60000 });
      const secs = (Date.now() - t0) / 1000;
      const note = await page.locator("[data-photo-note]").innerText();
      assert.doesNotMatch(note, /^No photograph/, note);
      const px = await page.locator("[data-photos] img").first().evaluate(async (img) => {
        const r = await fetch(img.src);
        const b = await createImageBitmap(await r.blob());
        const c = new OffscreenCanvas(b.width, b.height);
        const g = c.getContext("2d");
        g.drawImage(b, 0, 0);
        const at = (x, y) => [...g.getImageData(Math.round(x * b.width), Math.round(y * b.height), 1, 1).data];
        return { w: b.width, centre: at(0.5, 0.5), corner: at(0.02, 0.02) };
      });
      // KR1: the side follows the device's measured speed (1024 px where it can afford it, never under 512), and the
      // caption says the side it was drawn at.
      const side = Number(/averaged at (\d+) px|drawn at twice/.exec(note)?.[1] ?? 1024);
      assert.equal(px.w, side, `the photograph is as wide as its caption says: ${px.w} px against ${side}`);
      assert.ok(px.w >= 512 && px.w <= 1024, `photographs are 512 to 1024 px across: ${px.w}`);
      assert.ok(px.centre[3] > 250 && px.centre[0] + px.centre[1] + px.centre[2] > 30, `the world is in the picture: ${px.centre}`);
      assert.ok(px.corner[3] < 10, `space around it is clear: ${px.corner}`);
      if (screens) {
        const b64 = await page.locator("[data-photos] img").first().evaluate(async (img) => {
          const buf = new Uint8Array(await (await fetch(img.src)).arrayBuffer());
          let bin = "";
          for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
          return btoa(bin);
        });
        writeFileSync(`${screens}/photograph-${label.replace(/[^a-z0-9]+/gi, "-")}.png`, Buffer.from(b64, "base64"));
      }
      console.log(`  photograph ${label}: ${secs.toFixed(1)} s; ${note}`);
      return secs;
    };
    if (TRUE) await useRecipe(gm, "true-colour"); // a photograph of the relief globe in the cloud
    await takePhoto(gm, name);
    await shot(gm, `render-photo-${name}`);
    const kept = await gm.evaluate(() => new Promise((res) => {
      const r = indexedDB.open("sse-media", 1);
      r.onsuccess = () => {
        const q = r.result.transaction("photographs").objectStore("photographs").count();
        q.onsuccess = () => res(q.result);
      };
      r.onerror = () => res(-1);
    }));
    assert.ok(kept >= 1, `the photograph is kept on this device: ${kept}`);

    // R4: edit the recipe (true colour, so True's) through checked edits; the globe previews it live, costs are shown, and
    // keeping it adds "mine".
    if (TRUE) {
      const before = await pixelsOf(gm, globe(gm));
      await gm.locator("[data-edit-recipe]").click();
      const exp = gm.locator('[data-recipe-editor] input[data-setting$=".exposure"]:not([disabled])').first();
      await exp.fill("3");
      await exp.dispatchEvent("change");
      await gm.locator("[data-edit-changes]").waitFor();
      assert.match(await gm.locator("[data-edit-changes]").innerText(), /Atmosphere \([a-z-]+\): exposure 1 to 3/);
      assert.match(await gm.locator("[data-edit-cost]").innerText(), /ms a frame of \d+ ms/);
      await gm.waitForFunction(() => /-mine-1$/.test(document.querySelector("[data-body] [data-tier]")?.getAttribute("data-recipe") ?? ""), null, { timeout: 10000 });
      await gm.waitForTimeout(600);
      const after = await pixelsOf(gm, globe(gm));
      assert.ok(after.upper[2] > before.upper[2] + 10, `more exposure is brighter: ${before.upper} to ${after.upper}`);
      await gm.locator("[data-keep-recipe]").click();
      assert.match(await gm.getByLabel("Recipe").locator("option:checked").innerText(), /^My true colour$/);
      await shot(gm, `render-recipe-edited-${name}`);
    }

    await drawOn(gm, "auto");
    await useRecipe(gm, "survey-relief");
    if (TRUE) {
      // True colour (R2): the air from the kernel's facts, physically lit, on gpu-high and the canvas.
      await useRecipe(gm, "true-colour");
      for (const t of ["gpu-high", "canvas"]) {
        await drawOn(gm, t);
        await gm.waitForFunction((t) => {
          const el = document.querySelector("[data-body] [data-tier]");
          return el && el.getAttribute("data-recipe") === "true-colour" && (el.getAttribute("data-tier") === t || t === "gpu-high") && Number(el.getAttribute("data-frames")) > 0;
        }, t, { timeout: 15000 });
        await gm.waitForTimeout(600);
        const got = await globe(gm).getAttribute("data-tier");
        const note = await gm.locator("[data-air-note]").innerText();
        assert.match(note, /^Air from the kernel: 1013 hPa at \d+ K, N2 78%, O2 21%; scale height 8\.\d km; blue light's path straight up scatters 2\d%/, note);
        const px = await pixelsOf(gm, globe(gm));
        // True wears the shared store's look (world stage step C), clouds included once the store has them, so the
        // ocean is looked for where it is clear: the bluest square of the grid over the disc (Alex, 6 Dec 2026).
        const sea = px.grid.reduce((best, c, i) => (c[2] - c[0] > px.grid[best][2] - px.grid[best][0] ? i : best), 0);
        assert.ok(px.grid[sea][2] > px.grid[sea][0] + 20, `${got}: the lit ocean under air is blue: ${px.grid[sea]}`);
        await shot(gm, `render-true-colour-${got}-${name}`);
        // VP5: still for half a second, the globe sharpens (jittered frames of the still passes averaged over it).
        await gm.waitForSelector('[data-body] canvas[data-rest="sharp"]', { state: "attached", timeout: 20000 });
        const sharp = await pixelsOf(gm, globe(gm));
        assert.ok(sharp.grid[sea][2] > sharp.grid[sea][0] + 20, `${got}: sharpened at rest, still the same blue ocean: ${sharp.grid[sea]}`);
      }
      await drawOn(gm, "auto");
      await useRecipe(gm, "survey-relief");
    }
    if (auto.tier === "gpu-basic") await gm.waitForFunction(() => document.querySelector("[data-body] [data-tier]")?.getAttribute("data-tier") === "gpu-basic", null, { timeout: 10000 });
    await more(gm, "Night chart");
    await gm.waitForTimeout(500);
    await shot(gm, `render-night-${name}`);
    await more(gm, "Night chart");
    assert.equal(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), hash, "drawing never changes the state hash");

    // R6: Earth through time. The kernel's surface_frames on the same globe: layers recolour it, the scrubber moves it
    // through the keyframes, and nothing changes the state hash.
    {
      const lc = gm.locator("[data-lapse-controls]");
      const t0 = Date.now();
      await lc.getByRole("button", { name: "Through time" }).click();
      await gm.waitForSelector('[data-lapse-controls][data-lapse="on"], [data-lapse-error]', { timeout: 30000 });
      const lerr = await lc.locator("[data-lapse-error]").count() ? await lc.locator("[data-lapse-error]").innerText() : "";
      assert.equal(lerr, "", "the kernel gave the world's history");
      const secs = (Date.now() - t0) / 1000;
      const today = await pixelsOf(gm, globe(gm));
      await lc.getByRole("radiogroup", { name: "Layer" }).getByRole("radio", { name: "Plates" }).click();
      await gm.waitForTimeout(800);
      await shot(gm, `render-lapse-plates-today-${name}`);
      const slider = lc.getByLabel("When");
      const min = Number(await slider.getAttribute("min"));
      await slider.fill(String(min + 600));
      await gm.waitForTimeout(800);
      await shot(gm, `render-lapse-plates-early-${name}`);
      assert.match(await lc.locator("[data-lapse-when]").innerText(), /billion years ago/);
      await lc.getByRole("radiogroup", { name: "Layer" }).getByRole("radio", { name: "Ice and glaciers" }).click();
      await gm.waitForTimeout(800);
      const iceEarly = await pixelsOf(gm, globe(gm));
      await shot(gm, `render-lapse-ice-early-${name}`);
      assert.notDeepEqual(iceEarly.grid, today.grid, "the past is drawn, not today's surface");
      const label = await globe(gm).getAttribute("aria-label");
      assert.match(label, /billion years ago, ice and glaciers: land \d+% of the surface/, label);
      // U22: the events are marked on the scrubber; a mark moves time to it and opens the why card with what lay there.
      assert.ok(Number(await lc.locator("[data-lapse-marks]").getAttribute("data-lapse-marks")) > 10, "the world's dated events are marked");
      await lc.locator(".mark.violent").first().click();
      const why = lc.locator("[data-lapse-why]");
      await why.waitFor();
      assert.ok((await why.locator(".said").innerText()).length > 5, "the event in words");
      await shot(gm, `render-lapse-why-${name}`);
      // R6c: the kernel's ice ages (all in the last few million years) on a strip of their own, read in thousands of years.
      const iceStrip = lc.locator("[data-lapse-ice]");
      if (await iceStrip.count()) {
        await iceStrip.locator(".mark.cold").last().click();
        await why.waitFor();
        assert.match(await why.locator(".said").innerText(), /^Ice age \d+ of \d+ in the last .+, begun .+ ago: /);
        assert.match(await lc.locator("[data-lapse-when]").innerText(), /thousand years ago|million years ago/);
        await shot(gm, `render-lapse-ice-age-${name}`);
        console.log(`  time lapse: ${await iceStrip.getAttribute("data-lapse-ice")} ice ages on their own strip`);
      } else console.log("  time lapse: this world has no dated ice ages (no orbit track)");
      // Play steps forward through the keyframes, and Pause holds it. Play runs from where the scrubber is and stops by
      // itself at today (from the start if it is already there), so it starts from the world's start, with the whole
      // history ahead: the step before leaves the time wherever its mark was, and from the last ice age, a few thousand
      // years before today, Play reached today and turned back into Play before Pause could be pressed.
      await slider.fill(String(min));
      await gm.waitForFunction((t) => Number(document.querySelector("[data-lapse-controls]")?.getAttribute("data-lapse-t")) === t, min);
      const lapseT = () => gm.evaluate(() => Number(document.querySelector("[data-lapse-controls]")?.getAttribute("data-lapse-t")));
      await lc.getByRole("button", { name: "Play" }).click();
      await gm.waitForFunction((t) => Number(document.querySelector("[data-lapse-controls]")?.getAttribute("data-lapse-t")) > t + 1, min);
      await lc.getByRole("button", { name: "Pause" }).click();
      const paused = await lapseT();
      assert.ok(paused > min, "Play moves time forward");
      await gm.waitForTimeout(1000);
      assert.equal(await lapseT(), paused, "Pause holds the time");
      assert.equal(await lc.locator("button.play").getAttribute("aria-pressed"), "false");
      await lc.getByRole("button", { name: "Back to today" }).click();
      await gm.waitForSelector('[data-lapse-controls][data-lapse="off"]');
      assert.equal(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), hash, "time lapse never changes the state hash");
      console.log(`  time lapse: Earth's history read in ${secs.toFixed(1)} s; ${label.split("Drag")[0].slice(-220)}`);
    }

    // R2b: today's weather. The kernel's weather op on the campaign's day lays clouds and haze over the same globe,
    // the words name the cover and the storms, and nothing changes the state hash.
    {
      const wc = gm.locator("[data-weather-controls]");
      const before = await pixelsOf(gm, globe(gm));
      const t0 = Date.now();
      await wc.getByRole("button", { name: "Today's weather" }).click();
      await gm.waitForSelector('[data-weather-controls][data-weather="on"], [data-weather-error]', { timeout: 30000 });
      const werr = await wc.locator("[data-weather-error]").count() ? await wc.locator("[data-weather-error]").innerText() : "";
      assert.equal(werr, "", "the kernel gave today's weather");
      const secs = (Date.now() - t0) / 1000;
      await gm.waitForTimeout(800);
      const cloudy = await pixelsOf(gm, globe(gm));
      await shot(gm, `render-weather-${name}`);
      const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      assert.ok(lum(cloudy.centre) + lum(cloudy.upper) > lum(before.centre) + lum(before.upper), `the clouds brighten the globe: ${cloudy.centre} ${cloudy.upper} (clear ${before.centre} ${before.upper})`);
      const label = await globe(gm).getAttribute("aria-label");
      assert.match(label, /weather on day [\d,]+: cloud over about \d+% of the globe/, label);
      await wc.getByRole("button", { name: "Clear the weather" }).click();
      await gm.waitForSelector('[data-weather-controls][data-weather="off"]');
      assert.equal(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), hash, "the weather never changes the state hash");
      console.log(`  weather: read in ${secs.toFixed(1)} s; ${label.slice(label.indexOf("weather on day"), label.indexOf("weather on day") + 260)}`);
    }

    // R5a: a star on the Body screen, drawn from the kernel's facts and activity, in visible light and X-rays.
    {
      await go(gm, "system");
      await gm.locator('.area-chart .body[aria-label^="Sun"]').first().click();
      await go(gm, "body");
      const disc = gm.locator("[data-star] [data-band]");
      await disc.waitFor({ timeout: 20000 });
      const regime = await gm.locator("[data-star] [data-regime]").innerText();
      assert.match(regime, /^(quiet|moderate|active|saturated)/, regime);
      const vis = await pixelsOf(gm, disc);
      assert.ok(vis.centre[0] > 200 && vis.centre[1] > 180, `the Sun's centre is bright and near white: ${vis.centre}`);
      await shot(gm, `render-star-visible-${name}`);
      // VP-S3: hiding the disc shows the visible corona round a black disc, its shape from the cycle, said in words.
      await gm.locator("[data-hide-disc]").click();
      await gm.waitForFunction(() => document.querySelector("[data-corona-words]")?.getAttribute("data-corona-words") === "yes");
      await gm.waitForTimeout(200);
      const hid = await pixelsOf(gm, disc);
      assert.ok(hid.centre[0] < 20 && hid.centre[1] < 20, `the disc is hidden: ${hid.centre}`);
      assert.match(await gm.locator("[data-corona-words]").innerText(), /Baumbach/);
      await shot(gm, `render-star-corona-${name}`);
      await gm.locator("[data-hide-disc]").click();
      // X-rays come from the one Lens in the view controls (True), never a switch of the star's own (5 Dec 2026).
      assert.equal(await gm.locator("[data-star]").getByRole("button", { name: "X-ray" }).count(), 0, "the star has no light switch of its own");
      if (TRUE) {
        await view(gm, "View style", "True");
        await view(gm, "Lens", "X-ray");
        await gm.waitForFunction(() => document.querySelector("[data-star] [data-band]")?.getAttribute("data-band") === "xray");
        await gm.waitForTimeout(200);
        const xr = await pixelsOf(gm, disc);
        // In X-rays the photosphere does not show; what is seen is the hot corona in front of it, on the mapped (violet) scale.
        assert.ok(xr.centre[2] > xr.centre[1] + 30 && vis.centre[1] - xr.centre[1] > 40, `the X-ray view is the corona's mapped colour: ${xr.centre} (visible ${vis.centre})`);
        await shot(gm, `render-star-xray-${name}`);
      }
      // O10 cells: the Sun's granules (about 1,000 across) are far below a pixel on this disc, so it is drawn plain and says so.
      const gw = await gm.locator("[data-star] [data-granule-words]").innerText();
      assert.ok(/Granules about 1,3\d\d km wide/.test(gw) && /too small to draw/.test(gw), `the Sun's granules in words: ${gw}`);
      assert.equal(await gm.locator("[data-star] [data-granules]").getAttribute("data-granules"), "0");
      console.log(`  star: Sun ${regime}; ${await gm.locator("[data-star] [data-spot-words]").innerText()}; ${await gm.locator("[data-star] [data-flares]").innerText()}`);
      assert.equal(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), hash, "drawing a star never changes the state hash");
    }
    console.log(`render e2e ${name}: tiers ok (auto chose ${auto.tier}/${auto.backend}; ${parity})`);

    // The governor on an emulated low-end phone (Chromium only: CPU throttling is a CDP feature).
    if (name === "chromium") {
      for (const tier of ["canvas", "auto"]) {
        const ctx = await browser.newContext({ ...devices["Moto G4"] });
        const ph = await ctx.newPage();
        collectErrors(ph, errors);
        await openEarth(ph);
        // A page wider than the phone moves the visual viewport off the layout one, and taps land beside their targets.
        const widths = await ph.evaluate(() => ({ screen: screen.width, page: document.scrollingElement.scrollWidth }));
        assert.ok(widths.page <= widths.screen, `the phone page has no sideways scroll: ${JSON.stringify(widths)}`);
        const cdp = await ctx.newCDPSession(ph);
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        await drawOn(ph, tier);
        if (tier === "auto") {
          if (TRUE) await useRecipe(ph, "true-colour");
          const secs = await takePhoto(ph, "on the Moto G4 emulation");
          // The photograph keeps to its own refining budget (6 s): it stops before a frame that would pass it, so it either
          // finished inside the budget or made only the one frame it always makes. That is checked exactly. Wall time on an
          // emulated phone depends on how busy the machine is (9 to 11 s on a desk machine, about twice that on shared
          // runners), so the 10 s target is reported, with a gross bound of 25 s that still catches a refining loop that ignores
          // its budget (33 s before the budget existed).
          const note = await ph.locator("[data-photo-note]").innerText();
          const made = Number(/Made in ([\d.]+) s/.exec(note)?.[1]);
          const frames = Number(/(\d+) frames? averaged/.exec(note)?.[1]);
          assert.ok(frames === 1 || made <= 6.5, `refining stops at its budget: ${frames} frames in ${made} s`);
          assert.ok(secs < 25, `a photograph on the emulated phone finishes: ${secs} s`);
          console.log(`  phone photograph against the 10 s target: ${secs < 10 ? "met" : "not met on this machine"} (${secs.toFixed(1)} s)`);
          await useRecipe(ph, "survey-relief");
        }
        // On the phone the time ruler sticks to the bottom of the screen (148 px of 687 on the Moto G4). Scrolled only "into
        // view", the box can land under it, so bring it to the middle of the screen first.
        const spin = ph.getByLabel("Spin");
        await spin.evaluate((el) => el.scrollIntoView({ block: "center" }));
        await spin.check();
        // Let it run: about 15 s of spinning frames.
        await ph.waitForTimeout(15000);
        // One snapshot of the globe's attributes and the badge, read in the same task, so they describe the same status.
        const snap = () => ph.evaluate(() => {
          const el = document.querySelector("[data-body] [data-tier]");
          const n = (k) => Number(el.getAttribute(k));
          return { ms: n("data-frame-ms"), budget: n("data-budget-ms"), level: n("data-level"), max: n("data-max"), frames: n("data-frames"), work: el.getAttribute("data-work-ms"), used: `${el.getAttribute("data-tier")}/${el.getAttribute("data-backend")}`, badge: document.querySelector("[data-badge]").textContent.trim() };
        });
        // Settled means: within budget (and the badge names any reduction), or every reduction taken and the badge says it is
        // still over. The governor steps only after 10 frames over or 90 under, so a snapshot can fall between a change and
        // its settling; poll until a snapshot is settled (up to 10 s). A loop that never settles fails. Just after a step the
        // frame time is blank (0 here), not yet measured at the new level: that is not settled (26 Dec 2026, a phone still
        // stepping down was read as held).
        const settled = (x) => x.ms > 0 && ((x.ms <= x.budget * 1.15 && (x.level === 0 || /Reduced:/.test(x.badge))) || (x.level === x.max && /Over budget at the plainest setting/.test(x.badge)));
        let s = await snap();
        for (let i = 0; i < 20 && !settled(s); i++) {
          await ph.waitForTimeout(500);
          s = await snap();
        }
        await shot(ph, `render-phone-${tier}`);
        console.log(`  work per frame ${s.work} ms`);
        console.log(`  Moto G4 emulation, 4x CPU, ${tier} (${s.used}): level ${s.level} of ${s.max}, smoothed frame ${s.ms} ms against ${s.budget} ms, ${s.frames} frames; badge "${s.badge}"`);
        assert.ok(s.frames > 20, "it kept drawing");
        assert.ok(settled(s), `the governor holds the budget, or takes every reduction and says it is still over: ${JSON.stringify(s)}`);
        if (tier === "auto") {
          // The card's own small globe is scrolled out of sight above: it waits, and draws once it comes near. Drawn unseen,
          // its first frame's shaders held this page for 11 s, and the main globe stood still (26 Dec 2026).
          await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
          const small = ph.locator("canvas[data-true-globe='drawn']");
          await small.waitFor({ state: "attached", timeout: 30000 });
          await ph.waitForTimeout(500);
          const unseen = await small.evaluate((c) => ({ bottom: c.getBoundingClientRect().bottom, rest: c.dataset.rest ?? null }));
          assert.ok(unseen.bottom < -100, `the card's globe is out of sight here: ${JSON.stringify(unseen)}`);
          assert.equal(unseen.rest, null, "a globe out of sight is not drawn");
          await small.evaluate((c) => c.scrollIntoView({ block: "center" }));
          await ph.waitForFunction(() => !!document.querySelector("canvas[data-true-globe]")?.dataset.rest, null, { timeout: 30000 });
        }
        await ctx.close();
      }
    }
    await browser.close();
    assert.deepEqual(errors, [], `${name}: page errors`);
  }
} finally {
  server.kill();
}
