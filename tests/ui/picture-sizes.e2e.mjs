// Wide pictures and a plain colour behind (US3), against the built shell: in True with the Sky off, the space behind a
// system is exactly the colour asked for, on the page and in the saved picture; a postcard saves wide from the same
// camera, at the same height of view; the size is remembered.
// Usage: node tests/ui/picture-sizes.e2e.mjs [--screens <dir>] [--4k].
import { keepGlobe } from "./chart-first.mjs";
import { copyFileSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { more } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
import { trueOnly } from "./true.mjs";
keepGlobe();

trueOnly();
const { screens } = cli();
const server = await serve();
const shot = shooter(screens);
const browser = await chromium.launch();
try {
  const errors = [];
  let page;
  const open = async () => {
    page = await (await browser.newContext({ viewport: { width: 1000, height: 640 } })).newPage();
    collectErrors(page, errors);
    await startAt(page, server.base);
    await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
  };
  await open();
  const drive = (c, a) => page.evaluate(([x, y]) => globalThis.sse.drive(x, y), [c, a]);
  // Framed on a world of its own, the Sky off and green behind it.
  await page.locator(".area-chart .body").nth(2).waitFor();
  const selected = await page.locator(".area-chart .body[data-body-id], .area-chart .body").nth(2).getAttribute("data-address");
  const scope = selected.match(/u:[^/]+\/sys:[\w@-]+/)[0];
  const view = { style: "true", seen: "free", hud: false, sky: false, behind: "#00b140" };
  assert.equal((await drive("go", { to: { scope, scale: "system", instrument: "sse.workspace.gm", selected, view } })).status, "done");
  await page.locator(".s3d").waitFor({ timeout: 60000 });
  await page.waitForFunction(() => /\|sharp\|/.test(document.querySelector("canvas.gpu")?.dataset.quality ?? ""), null, { timeout: 60000 });
  await shot(page, "1-live-green");
  // What the page shows, read from a picture of it.
  const colours = (png) =>
    page.evaluate(async (b64) => {
      const i = new Image();
      i.src = `data:image/png;base64,${b64}`;
      await i.decode();
      const c = document.createElement("canvas");
      [c.width, c.height] = [i.width, i.height];
      const x = c.getContext("2d");
      x.drawImage(i, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      let [same, dark] = [0, 0];
      for (let p = 0; p < d.length; p += 4) if (Math.abs(d[p]) <= 2 && Math.abs(d[p + 1] - 177) <= 2 && Math.abs(d[p + 2] - 64) <= 2) same++;
        // The colour gone dark: what a glow taken for something solid does to it.
        else if (d[p + 1] > 80 && d[p + 1] < 165 && d[p] < d[p + 1] * 0.6 && d[p + 2] < d[p + 1] * 0.6) dark++;
      return { w: c.width, h: c.height, green: same / (d.length / 4), dark: dark / (d.length / 4) };
    }, png.toString("base64"));
  const live = await colours(await page.locator("canvas.gpu").screenshot());
  assert.ok(live.green > 0.4, `the space behind is exactly the green asked for: ${JSON.stringify(live)}`);
  assert.equal((await drive("take_postcard", {})).status, "done");
  await page.locator("[data-postcard-drawn]").waitFor({ timeout: 60000 });
  await page.waitForFunction(() => !document.querySelector("[data-postcard-progress]"), null, { timeout: 60000 });
  await shot(page, "2-card");
  await page.locator("[data-postcard-turn]").click();
  const footOf = () => page.locator("[data-postcard-back] .foot");
  let foot = footOf();
  await foot.locator("[data-postcard-credit]").uncheck();
  for (const [id, w, h] of [["wide", 1920, 1080], ...(process.argv.includes("--4k") ? [["4k", 3840, 2160]] : [])]) {
    await foot.locator("[data-postcard-size]").selectOption(id);
    assert.equal(await page.evaluate(() => localStorage.getItem("sse4.picture-size")), id);
    const t0 = Date.now();
    const [file] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), foot.locator("[data-postcard-save]").click()]);
    const png = readFileSync(await file.path());
    const got = await colours(png);
    console.log(id, Date.now() - t0, "ms", JSON.stringify(got));
    if (screens) copyFileSync(await file.path(), `${screens}/3-${id}.png`);
    assert.deepEqual([got.w, got.h], [w, h]);
    assert.ok(got.green > 0.8, "green behind in the saved picture too");
    assert.ok(got.dark < 0.01, "and no dark ring round the star");
  }
  await shot(page, "4-back");

  // A world's own globe: the colour picked on the card itself, its picture wide. A fresh page, in Chart.
  await open();
  await more(page, "Make a system");
  const dlg = page.getByRole("dialog", { name: "Make a system" });
  await dlg.getByRole("tab", { name: "Import a V3 save" }).click();
  await dlg.getByRole("button", { name: "Try a sample save" }).click();
  await dlg.getByLabel("Import report").waitFor({ timeout: 8000 });
  await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
  const earth = await page.locator('.area-chart .body[aria-label^="Earth"]').first().getAttribute("data-address", { timeout: 15000 });
  // The sky off as it is taken: a whole sky takes minutes to read on a software GPU.
  assert.equal((await drive("go", { to: { scope: earth.replace(/\/body.*$/, ""), scale: "world", instrument: "sse.workspace.gm.body", selected: earth, view: { style: "true", seen: "free", hud: false, sky: false } } })).status, "done");
  await page.waitForSelector("[data-space-behind='black']", { timeout: 60000 });
  await page.waitForSelector("[data-body] [data-tier]:not([data-tier='']):not([data-frames='0'])", { timeout: 60000 });
  assert.equal((await drive("take_postcard", {})).status, "done");
  await page.locator("[data-postcard-drawn]").waitFor({ timeout: 60000 });
  await page.locator("[data-postcard-relook]").click();
  await page.locator("[data-postcard-relook-panel]").getByRole("button", { name: /^HUD/ }).click();
  const behind = page.getByRole("group", { name: "Behind" });
  await behind.getByRole("button", { name: "Own" }).click();
  await page.locator("[data-behind-own]").waitFor();
  await behind.getByRole("button", { name: "Green" }).click();
  await page.waitForFunction(() => {
    const c = document.querySelector("[data-postcard-drawn]");
    const t = document.createElement("canvas");
    const g = c && t.getContext("2d");
    if (!g) return false;
    g.drawImage(c, 0, 0);
    return String(g.getImageData(4, 4, 1, 1).data) === "0,177,64,255";
  }, null, { timeout: 60000 });
  await shot(page, "5-panel");
  await page.keyboard.press("Escape");
  await page.locator("[data-postcard-turn]").click();
  foot = footOf();
  await foot.locator("[data-postcard-size]").selectOption("wide");
  const [file] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), foot.locator("[data-postcard-save]").click()]);
  if (screens) copyFileSync(await file.path(), `${screens}/6-globe-wide.png`);
  const globe = await colours(readFileSync(await file.path()));
  assert.deepEqual([globe.w, globe.h], [1920, 1080]);
  assert.ok(globe.green > 0.4 && globe.green < 0.9, `a globe on green: ${JSON.stringify(globe)}`);
  assert.deepEqual(errors, []);
  console.log("picture sizes e2e: ok");
} finally {
  await browser.close();
  server.kill();
}
