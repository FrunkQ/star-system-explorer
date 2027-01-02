// A pack's own star systems and ships, in a real browser against the built shell (scripts/build-shell.sh first): the
// Hail Mary fan pack is added as a file, Make a system offers its systems, Tau Ceti opens with Adrian on the chart,
// Adrian's globe and air are read, and the Shipyard lists and opens both ships, and
// the story's postcards are on the wall.
// Usage: node tests/ui/pack-systems.e2e.mjs [--screens DIR]
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { depth, desk, go, more } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const shot = shooter(screens);
const server = await serve();
const file = "store-packs/hail-mary/pack.json";

let failed = false;
try {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 });
  const errors = collectErrors(page);
  /** The mean colour of a picture, 0 to 255 for red, green and blue. */
  const colour = (png) =>
    page.evaluate(async (d) => {
      const im = await createImageBitmap(await (await fetch(`data:image/png;base64,${d}`)).blob());
      const c = Object.assign(document.createElement("canvas"), { width: im.width, height: im.height }).getContext("2d");
      c.drawImage(im, 0, 0);
      const px = c.getImageData(0, 0, im.width, im.height).data;
      return [0, 1, 2].map((k) => px.reduce((s, x, i) => (i % 4 === k ? s + x : s), 0) / (px.length / 4));
    }, png.toString("base64"));
  /** The face of a picture of a globe: the largest square inside the globe, which fills the picture's height. A smaller
   * one would only say whose streak lies there today, since the green is streaked with dark red and the weather carries both. */
  const FACE = 0.7;
  const face = (b) => ({ x: b.x + (b.width - FACE * b.height) / 2, y: b.y + ((1 - FACE) * b.height) / 2, width: FACE * b.height, height: FACE * b.height });
  await startAt(page, server.base, "sol");
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  // A star whose light, size and heat are all typed and don't fit each other: its card says both, and which lights its worlds.
  await page.locator('.area-chart .body[aria-label^="Sun"] .hit').first().click();
  await desk(page, "Edit");
  await depth(page, "Science");
  for (const [field, typed] of [["Luminosity", "2"], ["Radius", "1"], ["Surface", "5772"]]) {
    const row = page.locator(".field").filter({ hasText: new RegExp(`^${field}`, "i") }).first();
    const input = row.locator("input");
    await input.fill(typed);
    await input.press("Enter");
    // Its label says it was set once the card shows the star as it now is.
    await row.filter({ hasText: /·\s*set/i }).waitFor({ timeout: 30000 });
  }
  const beside = await page.locator('[data-beside="luminosity_sun"]').innerText({ timeout: 20000 });
  assert.match(beside, /^Stated 2 L☉; its size and heat give 1(\.00?)? L☉\. Its worlds are lit by the stated figure\.$/);
  await shot(page, "typed-apart");
  await depth(page, "Curious");
  await desk(page, "Explore");
  await more(page, "Campaign…");
  const od = page.getByRole("dialog", { name: "Campaign" });
  await od.getByLabel("File", { exact: true }).setInputFiles(file);
  await od.locator("[data-pack-check]").waitFor({ timeout: 120000 });
  await od.getByRole("button", { name: "Add it to this campaign" }).click();
  await od.getByText(/^Added\./).waitFor({ timeout: 120000 });
  // Where it was added, a press goes to each system it brings.
  assert.deepEqual((await od.locator("[data-go-system]").allInnerTexts()).sort(), ["Go to 40 Eridani", "Go to Tau Ceti"]);
  await shot(page, "added");
  await od.getByRole("button", { name: "Close", exact: true }).click();

  await go(page, "system");
  // Every list of systems offers them beside the campaign's own (Alex, 31 Dec 2026: only Kestrel and Sol were there).
  const switcher = page.locator(".sys-switch select");
  assert.deepEqual((await switcher.locator('optgroup[label="From your packs"] option').allInnerTexts()).sort(), ["40 Eridani", "Tau Ceti"]);
  await page.locator('[data-level-go="local"]').click();
  await page.locator('[data-level-open="local"]').click();
  const local = page.locator('[data-level-list="local"]');
  assert.deepEqual((await local.locator('[data-level-thing^="pack:"]').evaluateAll((l) => l.map((e) => e.getAttribute("data-level-thing")))).sort(), ["pack:40_eridani", "pack:tau_ceti"]);
  await shot(page, "local-list");
  await page.keyboard.press("Escape");
  await go(page, "system");
  await switcher.selectOption({ label: "40 Eridani" });
  await page.waitForFunction(() => document.querySelector(".sys-switch select")?.value.endsWith("/sys:40-eridani"), null, { timeout: 60000 });
  assert.deepEqual(await switcher.locator('optgroup[label="From your packs"] option').allInnerTexts(), ["Tau Ceti"], "an opened one is the campaign's own");
  await more(page, "Make a system");
  const dlg = page.getByRole("dialog", { name: "Make a system" });
  const offered = await dlg.locator("[data-pack-system]").evaluateAll((l) => l.map((e) => e.getAttribute("data-pack-system")));
  assert.deepEqual(offered.sort(), ["40_eridani", "tau_ceti"]);
  await shot(page, "offered");
  await dlg.locator('[data-pack-system="tau_ceti"]').click();
  const adrian = page.locator('.area-chart .body[aria-label^="Adrian"]').first();
  await adrian.waitFor({ timeout: 60000 }).catch(async (e) => {
    await shot(page, "no-adrian");
    throw new Error(`no Adrian: ${(await page.locator("body").innerText()).slice(0, 600)} (${e.message})`);
  });
  await shot(page, "tau-ceti");
  // Tau Ceti's light, size and heat come from one measurement and agree, so its card gives one figure and nothing beside it.
  await page.locator('.area-chart .body[aria-label^="Tau Ceti,"] .hit, .area-chart .body[aria-label="Tau Ceti"] .hit').first().click();
  await depth(page, "Science");
  await page.locator('.field [aria-label="Why luminosity?"]').first().waitFor({ timeout: 20000 });
  assert.equal(await page.locator('[data-beside="luminosity_sun"]').count(), 0, "the star's figures agree");
  await depth(page, "Curious");
  await adrian.locator(".hit").click();
  await go(page, "body");
  await page.waitForSelector("[data-body] [data-tier]:not([data-tier='']):not([data-facing]) canvas", { timeout: 40000 }).catch(async (e) => {
    await shot(page, "no-globe");
    throw new Error(`Adrian's globe was not drawn: ${errors.join(" | ")} (${e.message})`);
  });
  // Its living layers, from the pack: with the day's weather on, the globe's face is green. The picture must
  // still be the new one after it has come to rest (a slow GPU put the old one back, 25 Dec 2026).
  const weather = page.locator("[data-weather-controls] button", { hasText: "Today's weather" }).first();
  await weather.scrollIntoViewIfNeeded();
  await weather.click();
  await page.waitForSelector('[data-weather-controls][data-weather="on"]', { timeout: 60000 });
  await page.waitForSelector('[data-body] [data-tier] canvas[data-rest="sharp"]', { timeout: 60000 });
  await page.waitForTimeout(1000);
  const box = await page.locator("[data-body] [data-tier]").first().boundingBox();
  const png = await page.screenshot({ clip: face(box) });
  const [r, g, b] = await colour(png);
  assert.ok(g > 1.2 * r && g > 1.2 * b, `Adrian is green under its Taumoeba: ${[r, g, b].map(Math.round)}`);
  await shot(page, "adrian");
  // The shutter keeps that weather too, as the world's own "Take a postcard" does: the card's front is drawn green.
  assert.equal((await page.evaluate(() => window.sse.drive("take_postcard", {}))).status, "done");
  const front = page.locator("[data-postcard-drawn]").first();
  await front.waitFor({ timeout: 90000 });
  await page.waitForFunction(() => !document.querySelector("[data-postcard-progress]"), null, { timeout: 90000 });
  const drawn = await front.boundingBox();
  const card = await colour(await page.screenshot({ clip: face(drawn) }));
  assert.ok(card[1] > 1.2 * card[0] && card[1] > 1.2 * card[2], `and so is the card the shutter took: ${card.map(Math.round)}`);

  // The pack's set of two ships goes into orbit in one press, each under its own name, with nothing on the ground.
  await go(page, "system");
  await adrian.locator(".hit").click();
  await page.evaluate(() => window.sse.drive("add_construct", {}));
  const form = page.locator("[data-construct-dialog] [data-add-construct]");
  await form.locator('[data-construct-group="fan.hail-mary.meeting"]').click({ timeout: 30000 });
  assert.equal(await form.locator("[data-construct-spot]").count(), 0, "no spot on the ground is asked for");
  await form.locator("[data-construct-add]").click();
  await page.locator("[data-clip-note]", { hasText: "1500 km above Adrian" }).waitFor({ timeout: 60000 });
  await page.waitForFunction(() => Number(document.querySelector(".ships")?.getAttribute("data-ships")) >= 2, null, { timeout: 30000 });
  await shot(page, "met-in-orbit");

  // A pack that says where its star is measured to be makes it a place a ship can go: the Solar System and Tau Ceti are
  // offered by name between the stars, 11.91 light years (3.65 pc) apart, and the ship's clock runs slower than home's.
  await go(page, "voyages");
  await page.locator("[data-scale-pick=stars]").click();
  const voy = page.locator(".voy");
  await voy.locator("[data-to-own]").waitFor({ timeout: 90000 });
  const own = await voy.locator("[data-from-own] option").allInnerTexts();
  assert.ok(own.includes("The Solar System") && own.includes("Tau Ceti"), `offered: ${own}`);
  await voy.locator("[data-ship]").selectOption("relativistic-probe");
  await voy.locator("[data-from-own]").selectOption({ label: "The Solar System" });
  await voy.locator("[data-to-own]").selectOption({ label: "Tau Ceti" });
  await page.waitForFunction(() => /sys:sol>.*sys:/.test(document.querySelector(".voy")?.getAttribute("data-voyage") ?? ""), null, { timeout: 90000 }).catch(async (e) => {
    await shot(page, "no-voyage");
    throw new Error(`no voyage to Tau Ceti: ${(await voy.innerText()).slice(0, 900)} (${e.message})`);
  });
  assert.match(await voy.locator("[data-voyage-ledger] h3").innerText(), /Solar System to Tau Ceti/);
  assert.match(await voy.locator("[data-voyage-ledger] dl").innerText(), /3\.65 pc in 1 leg/);
  await shot(page, "sol-to-tau-ceti");

  // Both ships are in the Shipyard's list, and each opens as its parts.
  await desk(page, "Edit");
  await go(page, "ship-builder");
  const builder = page.locator("[data-builder-screen]");
  await builder.locator("[data-builder]").waitFor({ timeout: 30000 });
  for (const id of ["fan.hail-mary.hail-mary", "fan.hail-mary.blip-a"]) {
    await builder.locator("[data-example-ships]").click();
    await builder.locator(`[data-catalogue-ship="pack:${id}"]`).click();
    await page.waitForSelector(`[data-builder-screen][data-opened="pack:${id}"] canvas[data-ship-model]`, { timeout: 30000 });
    await page.waitForFunction(() => Number(document.querySelector("[data-builder] canvas[data-ship-model]")?.dataset.parts) >= 3, null, { timeout: 60000 });
    await page.waitForTimeout(1500);
    await shot(page, id.split(".").at(-1));
  }

  // The story's postcards are on the wall in order, each with its picture, and a ship's is drawn live from the pack.
  await go(page, "postcards");
  const cards = page.locator('[data-postcard-row="set:fan.hail-mary.postcards"] [data-postcard-tile]');
  await cards.first().waitFor({ timeout: 60000 });
  const told = JSON.parse(readFileSync("store-packs/hail-mary/postcards.json", "utf8")).cards.length;
  assert.ok(told >= 11, `the story has its cards: ${told}`);
  assert.equal(await cards.count(), told);
  assert.equal(await page.locator('[data-postcard-row="set:fan.hail-mary.postcards"] [data-postcard-press] img').count(), told, "each with its picture");
  // It is a story, so each says how long after the last it is: half way out, her own flight has taken six and a half years.
  assert.match(await cards.filter({ hasText: "Between the Sun and Tau Ceti" }).locator("[data-postcard-later]").innerText(), /^6\.6 years later$/);
  assert.equal(await cards.first().locator("[data-postcard-later]").count(), 0, "nothing comes before the first");
  // It is drawn on a canvas of its own, never in the one picture behind the levels.
  await page.evaluate(() => {
    window.__stills = new Set();
    new MutationObserver(() => document.querySelectorAll("[data-still-of] canvas").forEach((c) => window.__stills.add(c.closest("[data-level-picture]") ? "the screen's" : "its own"))).observe(document.body, { childList: true, subtree: true });
  });
  await cards.filter({ hasText: "Turning together" }).click();
  await page.locator("[data-postcard-drawn]").first().waitFor({ timeout: 90000 }).catch(async (e) => {
    const said = (await page.locator("body").innerText()).replace(/\s+/g, " ");
    throw new Error(`the ships' card was not drawn: ${said.slice(said.indexOf("All postcards"), said.indexOf("All postcards") + 400)} (${e.message})`);
  });
  assert.deepEqual(await page.evaluate(() => [...window.__stills]), ["its own"], "drawn on a canvas of its own");
  await shot(page, "postcards");

  // The closing shot is drawn live too, where the four beetles never flew: four engines, each a white point.
  await page.locator("[data-postcard-close]").click();
  await cards.filter({ hasText: "The beetles go home" }).click();
  const close = page.locator('[data-postcard="fan.hail-mary.card-beetles-away"] [data-postcard-drawn]');
  await close.waitFor({ timeout: 90000 });
  await page.waitForFunction(() => !document.querySelector("[data-postcard-progress]"), null, { timeout: 90000 });
  await shot(page, "beetles-go-home");
  const points = await close.evaluate((canvas) => {
    const c = Object.assign(document.createElement("canvas"), { width: 256, height: 256 }).getContext("2d");
    c.drawImage(canvas, 0, 0, 256, 256);
    const px = c.getImageData(0, 0, 256, 256).data;
    const lit = new Set(Array.from({ length: 256 * 256 }, (_, i) => i).filter((i) => Math.min(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) > 110));
    let n = 0;
    for (const first of lit) {
      n += 1;
      for (const queue = [first]; queue.length; ) {
        const i = queue.pop();
        if (lit.delete(i)) queue.push(i - 1, i + 1, i - 256, i + 256, i - 257, i - 255, i + 255, i + 257);
      }
    }
    return n;
  });
  assert.equal(points, 4, `${points} engines are lit`);

  // Opened again another day, the campaign still lists the systems its packs gave it.
  await page.waitForFunction(() => /^Kept/i.test(document.querySelector("[data-kept]")?.textContent ?? ""), null, { timeout: 60000 });
  await page.reload();
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 90000 });
  await page.locator('[data-level="system"] button').first().waitFor({ timeout: 60000 });
  if (await page.locator('[data-start] [data-door="chart"]').count()) await page.locator('[data-start] [data-door="chart"]').click();
  await go(page, "system");
  const kept = await switcher.locator(":scope > option").allInnerTexts();
  assert.ok(["The Solar System", "40 Eridani", "Tau Ceti"].every((n) => kept.includes(n)), `after a reload: ${kept}`);
  // The front page goes there too.
  await more(page, "Start sheet").catch(async () => page.locator("[data-more-start]").click());
  await page.locator('[data-pack-intro="fan.hail-mary"] [data-pack-go-system="tau_ceti"]').click({ timeout: 30000 });
  await page.waitForFunction(() => document.querySelector(".sys-switch select")?.value.endsWith("/sys:tau-ceti"), null, { timeout: 60000 });
  assert.deepEqual(errors, [], "no page errors");
  await browser.close();
  console.log("pack systems: ok");
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
