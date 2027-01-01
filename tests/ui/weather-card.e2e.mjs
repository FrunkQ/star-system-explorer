// WX0 in a real browser, against the built shell (scripts/build-shell.sh first). Usage: node tests/ui/weather-card.e2e.mjs
// [--screens <dir>]. The weather on the card: press a place on the globe, a place, a named point and a storm's mark on
// the world map, and a landing site; each gives the Weather section for that spot on the one card, and it closes again.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const server = await serve();
const shot = shooter(screens);
const card = "[data-weather-card]";
/** The card's words after its heading, which names the place. */
const figures = (t) => t.slice(t.indexOf("Temperature"));

try {
  const browser = await chromium.launch();
  const errors = [];
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  collectErrors(gm, errors);
  await startAt(gm, server.base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
  await go(gm, "system");
  await more(gm, "Make a system");
  const dlg = gm.getByRole("dialog", { name: "Make a system" });
  await dlg.getByRole("tab", { name: "Import a V3 save" }).click();
  await dlg.getByRole("button", { name: "Try a sample save" }).click();
  await dlg.getByLabel("Import report").waitFor({ timeout: 8000 });
  await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
  await gm.locator('.area-chart .body[aria-label^="Earth"]').first().waitFor({ timeout: 15000 });
  await gm.locator('.area-chart .body[aria-label^="Earth"]').first().locator(".hit").click();
  await go(gm, "body");
  await gm.waitForSelector("[data-body] [data-tier]:not([data-tier='']):not([data-facing]) canvas", { timeout: 40000 });

  // The globe: a press on the disc, not a drag.
  assert.equal(await gm.locator(card).count(), 0, "no weather until a place is pressed");
  const globe = gm.locator("[data-body] [data-tier]");
  const box = await globe.boundingBox();
  await gm.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.42);
  await gm.waitForSelector(`${card} [data-outside]`, { timeout: 30000 });
  assert.equal(await gm.locator("[data-weather-mark]").count(), 1, "the pressed place is marked");
  const where = await gm.locator("[data-weather-where]").innerText();
  assert.match(where, /°/, `the card says where: ${where}`);
  for (const id of ["temperature", "pressure", "wind"]) assert.equal(await gm.locator(`${card} [data-weather="${id}"]`).count(), 1, `${id} is on the card`);
  assert.equal(await gm.locator(`${card} [data-weather-coming]`).count(), 1, "what is coming is on the card");
  await gm.locator(card).scrollIntoViewIfNeeded();
  await shot(gm, "wx0-globe");
  console.log(`globe: ${(await gm.locator(card).innerText()).replace(/\s*\n\s*/g, " | ")}`);

  // The world map: anywhere, a named point, and a storm's mark.
  await gm.locator("[data-map-toggle]").first().click();
  await gm.waitForSelector("[data-map-press]", { timeout: 30000 });
  await gm.waitForSelector("[data-storm]", { timeout: 60000 });
  const before = await gm.locator(card).innerText();
  const map = await gm.locator("[data-map-press]").first().boundingBox();
  await gm.mouse.click(map.x + map.width * 0.35, map.y + map.height * 0.6);
  await gm.waitForFunction((was) => { const t = document.querySelector("[data-weather-where]")?.textContent; return t && t.trim() !== was.trim(); }, where, { timeout: 30000 });
  await gm.waitForSelector(`${card} [data-outside]`, { timeout: 30000 });
  assert.notEqual(figures(await gm.locator(card).innerText()), figures(before), "another place has its own weather");
  assert.equal(await gm.locator("[data-map-mark]").count(), 1, "the map marks the pressed place");
  await shot(gm, "wx0-map");
  await gm.locator("[data-storm]").first().click();
  await gm.waitForSelector(`${card} [data-weather-storm]`, { timeout: 30000 });
  await shot(gm, "wx0-storm");
  console.log(`storm: ${(await gm.locator("[data-weather-storm]").innerText()).replace(/\s*\n\s*/g, " | ")}`);

  // The Ground level: a landing site's card carries the same section.
  await go(gm, "surface");
  await gm.waitForSelector("[data-surface] [data-landmark-row^='peak']", { timeout: 40000 });
  await gm.locator("[data-landmark-row^='peak']").first().click();
  await gm.waitForSelector(`${card} [data-outside]`, { timeout: 40000 });
  assert.equal(await gm.locator("[data-weather-show]").count(), 1, "the GM chooses whether players see the rest");
  await gm.locator(card).scrollIntoViewIfNeeded();
  await shot(gm, "wx0-ground");
  console.log(`ground: ${(await gm.locator(card).innerText()).replace(/\s*\n\s*/g, " | ")}`);

  // A world with no air: star weather for the same section, by its own ground and its star's storms, never a season.
  await gm.locator(".place [data-picker-chip]").click();
  await gm.locator("[data-picker-find]").fill("moon");
  await gm.locator("[data-picker-pop] .tree li").filter({ has: gm.locator(".name", { hasText: /^Moon\b/ }) }).first().locator(".name").click();
  await go(gm, "surface");
  await gm.waitForSelector("[data-surface] [data-landmark-row]", { timeout: 60000 });
  await gm.locator("[data-landmark-row]").first().click();
  await gm.waitForSelector(`${card} [data-weather="ground-day"]`, { timeout: 60000 });
  await gm.waitForSelector(`${card} [data-weather-coming]`, { timeout: 30000 });
  const bare = (await gm.locator(card).innerText()).replace(/\s*\n\s*/g, " | ");
  console.log(`moon: ${bare}`);
  assert.match(bare, /^Star weather/i);
  assert.doesNotMatch(bare, /No storm in the next|Spring|Summer|Autumn|Winter/, "no weather and no Earth's seasons where there is no air");
  // An imported moon is not filed under its planet, and still has the star's wind at its planet's distance.
  assert.match(bare, /Star's wind \| \d+ km\/s/, "the star's wind reaches it");
  assert.match(bare, /storm from the star/i, "the star's storms are the forecast");
  await gm.locator(card).scrollIntoViewIfNeeded();
  await shot(gm, "wx0b-moon");

  assert.deepEqual(errors, [], "no page errors");
  await browser.close();
  console.log("weather card: ok");
} finally {
  server.kill();
}
