// Fill the screen over a 3D picture (US1): the picture alone, with no camera tools, zoom or picture notes on it; our
// logo opens it, and not once the credit is turned off in More. The switch is remembered.
// Usage: node tests/ui/fill-picture.e2e.mjs [--screens <dir>]. Needs packages/shell/dist.
import { keep3D } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

keep3D();
const { screens } = cli();
const server = await serve();
const shot = shooter(screens);
const browser = await chromium.launch();
try {
  const errors = [];
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage();
  collectErrors(page, errors);
  await startAt(page, server.base);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
  await desk(page, "Play");
  const tools = page.locator("[data-camera-orbit], [data-fill-hides], [data-camera-bar], [data-picture-notes]");
  const seen = () => tools.evaluateAll((es) => es.filter((e) => e.getClientRects().length).length);
  await page.waitForSelector("[data-camera-orbit]", { timeout: 30000 });
  assert.ok((await seen()) > 0, "the camera tools are there before");
  const logo = page.locator("[data-opening-logo]");

  await page.locator("body").press("f");
  await page.waitForSelector(".app[data-filled]");
  assert.ok(await logo.isVisible(), "our logo opens it");
  assert.equal(await seen(), 0, "nothing of the camera's is on the picture");
  await shot(page, "1-logo");
  await page.locator("body").press("f");
  await page.waitForSelector(".app:not([data-filled])");
  assert.ok((await seen()) > 0, "and they come back");

  // Off in More, and off stays off.
  await page.getByRole("button", { name: /^More/ }).first().click();
  await page.locator("[data-more-credit]").click();
  assert.equal(await page.evaluate(() => localStorage.getItem("sse4.credit")), "off");
  await page.locator("body").press("f");
  await page.waitForSelector(".app[data-filled]");
  assert.equal(await logo.count(), 0, "no logo with the credit off");
  await shot(page, "2-no-credit");
  assert.deepEqual(errors, []);
  console.log("fill picture e2e: ok");
} finally {
  await browser.close();
  server.kill();
}
