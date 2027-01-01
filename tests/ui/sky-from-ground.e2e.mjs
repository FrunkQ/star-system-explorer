// EC3 in a real browser, against the built shell (scripts/build-shell.sh first). Usage: node
// tests/ui/sky-from-ground.e2e.mjs [chromium] [--screens <dir>]. In True: at Luxor on 2 August 2027 the Moon stands
// before the Sun and none of its light is left; from the Moon the Earth hangs in the sky with its own face, and a press
// on it opens the one sky card and writes nothing.
import { trueOnly } from "./true.mjs";
trueOnly();
import assert from "node:assert/strict";
import { pinClock } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens);
/** Seconds since the campaign's epoch (J2000, on the clock the kernel keeps). */
const at = (iso) => Math.round((Date.parse(iso) - Date.UTC(2000, 0, 1, 12)) / 1000) + 69;

try {
  const browser = pinClock(await chromium.launch());
  const errors = [];
  const open = async (on, at_s, site) => {
    const page = await (await browser.newContext({ viewport: { width: 1000, height: 1100 } })).newPage();
    collectErrors(page, errors);
    await startAt(page, server.base, "sol", { timeout: 60000 });
    await page.waitForSelector("[data-motion]", { timeout: 60000 });
    const scope = decodeURIComponent(page.url()).match(/u:[^/]+\/sys:[\w@-]+/)[0];
    const r = await page.evaluate((to) => window.sse.drive("go", { to }), { scope, scale: "world", instrument: "sse.workspace.gm.surface", selected: `${scope}/${on}`, at_s, view: { style: "true", seen: "free", scale: "real", hud: true }, site });
    assert.equal(r.status, "done", JSON.stringify(r));
    return page;
  };
  const left = (page) => page.evaluate(() => document.querySelector("[data-star-left]")?.dataset.starLeft ?? null);
  const worn = (page, name) => page.waitForFunction((n) => Number(document.querySelector("[data-sky-worlds]")?.dataset.skyWorlds?.split(",").find((x) => x.startsWith(`${n}:up:`))?.split(":")[2] ?? 0) > 0, name, { timeout: 120000 });

  const luxor = await open("body:earth", at("2027-08-02T10:07:00Z"), { lat_deg: 25.7, lon_deg: 32.6, arrive: { height_m: 1.7, heading_deg: 180, pitch_deg: 70 } });
  await worn(luxor, "Moon");
  await luxor.waitForSelector("[data-star-left]", { timeout: 60000 });
  assert.equal(Number(await left(luxor)), 0, "total: none of the Sun's light is left");
  assert.match(await luxor.locator("[data-eclipse-sky]").first().textContent(), /whole of the star's face is hidden/);
  await shot(luxor, "luxor-total");
  await luxor.context().close();

  const moon = await open("body:earth/body:moon", at("2027-01-15T12:00:00Z"), { lat_deg: 0, lon_deg: 20, arrive: { height_m: 1.7, heading_deg: 270, pitch_deg: 60 } });
  await worn(moon, "Earth");
  assert.equal(await left(moon), null, "nothing stands before the Sun");
  const hash = () => moon.locator("[data-state-hash]").first().getAttribute("data-state-hash");
  const before = await hash();
  const name = moon.locator('[data-sky-name$="body:earth"]');
  await name.waitFor({ timeout: 30000 });
  const b = await name.boundingBox();
  // The name stands 8 px to the right of its world's edge.
  await moon.mouse.click(b.x - 14, b.y + b.height / 2);
  const card = moon.locator('[data-sky-card="body"]');
  await card.waitFor({ timeout: 10000 });
  assert.match(await card.innerText(), /Earth[\s\S]*A world of this system[\s\S]*% of its face lit/);
  assert.equal(await hash(), before, "a press keeps nothing");
  await shot(moon, "earth-from-the-moon");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("sky from the ground: totality at Luxor, and Earth over the Moon");
} finally {
  server.kill();
}
