// The big screen from anywhere (CN1), in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/big-screen.e2e.mjs [--screens <dir>]
// From the chart on Explore, S opens the panel and Enter puts the view on a screen. The view the GM is in never moves:
// another world shown, hidden, brought back, one step back, a preset kept there and fired by its number.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { chromium, cli, collectErrors, drive, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 400 });

try {
  const browser = await chromium.launch();
  const cx = await browser.newContext({ deviceScaleFactor: screens ? 2 : 1 });
  const errors = [];
  const gm = await cx.newPage();
  await gm.setViewportSize({ width: 1440, height: 900 });
  collectErrors(gm, errors, "gm");
  await startAt(gm, server.base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  await drive(gm, "desk", { desk: "explore" });
  assert.equal(await gm.locator("[data-big-screen]").count(), 0, "nobody exploring alone is offered it");
  const pick = (name) => gm.locator(`[role=button][aria-label^='${name}'] circle.hit`).first().click();
  const panel = gm.locator("[data-big-screen-panel]");
  const where = () => gm.evaluate(() => /** @type {any} */ (window).sse.where().record.instrument);

  await pick("Vault");
  const at = await where();
  await gm.keyboard.press("s");
  await panel.waitFor();
  const popup = cx.waitForEvent("page");
  await gm.keyboard.press("Enter");
  const wall = await popup;
  await wall.setViewportSize({ width: 1280, height: 720 });
  collectErrors(wall, errors, "wall");
  await wall.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  const shows = (n) => wall.waitForFunction((x) => document.querySelector("[data-view='sse.view.card'] article")?.getAttribute("aria-label") === x, n, { timeout: 20000 });
  await shows("Vault");

  // Another world, from the same view: S, Enter.
  await gm.bringToFront();
  await gm.keyboard.press("Escape");
  await panel.waitFor({ state: "detached" });
  await pick("Tarn");
  await gm.keyboard.press("s");
  await gm.keyboard.press("Enter");
  await shows("Tarn").catch(async (e) => {
    await gm.screenshot({ path: "/tmp/gm.png" });
    await wall.screenshot({ path: "/tmp/wall.png" });
    throw e;
  });

  await gm.keyboard.press("h");
  await wall.locator("[data-screens-off]").waitFor({ timeout: 15000 });
  assert.equal(await gm.locator("[data-big-screen-shows]").innerText(), "Hidden");
  await gm.keyboard.press("h");
  await shows("Tarn");

  // A button kept for it, then back one, then the button by its number.
  await gm.locator("[data-big-screen-keep]").click();
  await gm.locator("[data-big-screen-preset]").waitFor();
  for (let i = 0; i < 3; i++) await gm.locator("[data-big-screen-undo]").click();
  await shows("Vault");
  await gm.keyboard.press("1");
  await shows("Tarn");
  await shot(gm, "9-big-screen");
  await shot(wall, "10-the-wall");
  assert.equal(await where(), at, "the GM never left where they were");
  await gm.setViewportSize({ width: 820, height: 1100 });
  await shot(gm, "11-tablet");
  assert.ok(await gm.evaluate(() => { const r = document.querySelector("[data-big-screen-panel]").getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }), "the panel is on a tablet's screen");
  await gm.setViewportSize({ width: 390, height: 844 });
  await shot(gm, "12-phone");
  assert.ok(await gm.evaluate(() => { const r = document.querySelector("[data-big-screen-panel]").getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }), "and on a phone's");
  await gm.setViewportSize({ width: 1440, height: 900 });
  await gm.locator("[data-big-screen-all]").click();
  await gm.locator("[data-switchboard]").waitFor();
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("big screen: ok");
} finally {
  server.kill();
}
