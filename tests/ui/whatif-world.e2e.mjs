// The World screen shows the open what-if (30 Dec 2026): Mars given one and a half Earth oceans in a what-if is under
// ice on its globe and in its climate before "Keep it", as on the chart's card; the campaign's own Mars comes back when
// the what-if is thrown away, and a kept what-if reads the same as it did while it was tried. Nothing of a what-if reaches a player's screen. A real browser against
// the built shell (scripts/build-shell.sh first). Usage: node tests/ui/whatif-world.e2e.mjs [folder of a built shell]
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go } from "./nav.mjs";
import { chromium, collectErrors, drive, serve, startAt } from "./harness.mjs";
keepGlobe();

const server = await serve(process.argv[2]);
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  const gm = await context.newPage();
  const errors = collectErrors(gm);
  await startAt(gm, server.base, "sol");
  await gm.locator('.area-chart .body[aria-label^="Mars,"]').first().waitFor({ timeout: 30000 });
  await desk(gm, "Edit");
  const MARS = "u:kestrel/sys:sol/body:mars";
  const said = () => gm.evaluate(() => /Mars: [^\n]*? under (?:ice|water)/.exec(document.body.innerText)?.[0] ?? "");
  const says = async (words, why) => {
    for (let n = 0; n < 150 && !words.test(await said()); n++) await gm.waitForTimeout(200);
    assert.match(await said(), words, why);
  };
  const seas = async () => {
    await drive(gm, "system");
    await drive(gm, "select", { address: MARS });
    await gm.locator('[data-handles="world"]').waitFor({ timeout: 30000 });
    await drive(gm, "what_if", { does: "open" });
    await gm.waitForSelector("[data-branch-hash]");
    await gm.waitForTimeout(500);
    // Seas for the globe, and an orbit nearer the Sun for the climate (an ocean of ice alone leaves its warmth as it was).
    let n = 0;
    for (const [id, figure] of [["liquids", "1.5"], ["orbit", "1.3"]]) {
      await gm.locator(`[data-handle="${id}"]`).click();
      await gm.locator(`[data-strip="${id}"] [data-strip-figure]`).click();
      await gm.locator(`[data-strip="${id}"] [data-strip-entry]`).fill(figure);
      await gm.keyboard.press("Enter");
      await gm.waitForSelector(`[data-whatif-edits='${++n}']`, { timeout: 20000 });
    }
    await drive(gm, "world", { address: MARS });
  };

  // The campaign's Mars first, so its picture and climate are kept when the what-if opens.
  await drive(gm, "world", { address: MARS });
  await says(/^Mars: \d+% under ice$/, "the campaign's Mars");
  const own = await said();
  const climate = async () => {
    if (!(await gm.locator("[data-climate-why]").count())) await gm.locator("[data-climate-toggle]").click();
    await gm.locator("[data-climate-belts]").waitFor({ timeout: 30000 });
    return gm.locator("[data-climate-belts]").innerText();
  };
  const belts = await climate();

  await seas();
  await says(/^Mars: all under ice$/, "the what-if's Mars, not kept");
  // The last climate stays up until this one is in.
  for (let n = 0; n < 100 && (await climate()) === belts; n++) await gm.waitForTimeout(200);
  const tried = await climate();
  assert.notEqual(tried, belts, "its climate is the what-if's");

  // Thrown away with the World screen in front: the campaign's Mars, from what was kept of it.
  await drive(gm, "what_if", { does: "drop" });
  await says(new RegExp(`^${own}$`), "thrown away");
  for (let n = 0; n < 100 && (await climate()) !== belts; n++) await gm.waitForTimeout(200);
  assert.equal(await climate(), belts, "and its climate");

  await seas();
  await says(/^Mars: all under ice$/, "tried again");
  await drive(gm, "what_if", { does: "keep" });
  await gm.waitForFunction(() => !document.querySelector("main.stage[data-branch]"));
  await gm.waitForTimeout(3000);
  await says(/^Mars: all under ice$/, "kept");
  // The campaign's climate stays up until this one is in, as above: two seconds here, past the pause on a slow machine.
  for (let n = 0; n < 100 && (await climate()) !== tried; n++) await gm.waitForTimeout(200);
  assert.equal(await climate(), tried, "kept, the climate is the one that was tried");

  // A what-if stays off players' screens: Mars's Land screen is on the table, then a landing on a colder what-if Mars is
  // flown by the game master. The players keep the campaign's, whatever the game master's own screen says.
  const site = async () => {
    await go(gm, "surface");
    const map = gm.locator("[data-site-map]");
    await map.waitFor({ timeout: 30000 });
    const box = await map.boundingBox();
    await map.click({ position: { x: box.width * 0.6, y: box.height * 0.45 } });
    await gm.waitForSelector("[data-surface]:not([data-verdict=''])", { timeout: 30000 });
  };
  const outside = async (p) => {
    const o = p.locator("[data-weather-card] [data-outside]").first();
    await o.waitFor({ timeout: 60000 });
    return o.innerText();
  };
  await desk(gm, "Play");
  const popup = context.waitForEvent("page", { timeout: 3000 }).catch(() => null);
  await gm.getByRole("button", { name: "Share with players" }).click();
  await (await popup)?.close();
  const pl = await context.newPage();
  await pl.goto(await gm.getAttribute("[data-players-link]", "data-players-link"));
  await pl.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await site();
  await gm.locator("[data-send-view]").click();
  const told = await outside(pl);
  const mine = await outside(gm);

  await desk(gm, "Edit");
  await drive(gm, "system");
  await drive(gm, "select", { address: MARS });
  await gm.locator('[data-handles="world"]').waitFor({ timeout: 30000 });
  await drive(gm, "what_if", { does: "open" });
  await gm.waitForSelector("[data-branch-hash]");
  await gm.waitForTimeout(500);
  await gm.locator('[data-handle="orbit"]').click();
  await gm.locator('[data-strip="orbit"] [data-strip-figure]').click();
  await gm.locator('[data-strip="orbit"] [data-strip-entry]').fill("3");
  await gm.keyboard.press("Enter");
  await gm.waitForSelector("[data-whatif-edits='1']", { timeout: 20000 });
  await drive(gm, "world", { address: MARS });
  await site();
  for (let n = 0; n < 150 && (await outside(gm)) === mine; n++) await gm.waitForTimeout(200);
  assert.notEqual(await outside(gm), mine, "the game master lands on the what-if's Mars");
  await gm.waitForTimeout(3000);
  assert.equal(await outside(pl), told, "the players' screen stays on the campaign's Mars");

  assert.deepEqual(errors, [], errors.join("\n"));
  console.log("what-if on the World screen e2e: ok");
} finally {
  await browser.close();
  server.kill();
}
