// The Another Bug Hunt fan pack in a real browser, against the built shell (scripts/build-shell.sh first): the pack is
// added as a file, Make a system opens Samsa, "Find a place for Samsa VI colony" finds jungle, a valley that holds a dam and a storm on its way, and "Put something here" offers the
// pack's own set of sites and puts them down in one press, The Metamorphosis and the drop ship in orbit and the rest on the ground.
// Usage: node tests/ui/bug-hunt.e2e.mjs [--screens DIR]
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, more } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const shot = shooter(screens, { settle: 1500 });
const server = await serve();
const surface = "[data-surface]";

try {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 });
  const errors = collectErrors(page);
  await startAt(page, server.base);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  // The packs it needs first (the starship parts, then the ships built from them), as the GM would add them.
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
  const six = page.locator('.area-chart .body[aria-label^="Samsa VI,"], .area-chart .body[aria-label="Samsa VI"]').first();
  await six.waitFor({ timeout: 60000 });
  await shot(page, "1-samsa");
  await six.locator(".hit").click();
  await go(page, "surface");
  await page.locator(`${surface} [data-site-map]`).waitFor({ timeout: 60000 });
  await page.locator("[data-find-setting]").click();
  await page.locator("[data-found-place]").waitFor({ timeout: 120000 });
  const found = await page.locator("[data-found-place]").innerText();
  assert.match(found, /holds a dam 60 m high/);
  // A storm that brings heavy rain, not one that only passes by: over 20 mm a day where it is worst.
  assert.ok(Number(/with ([\d.]+) mm of rain a day/.exec(found)?.[1]) > 20, found);
  // The set's drop ship, waiting in orbit, flies the drop in place of the app's own craft.
  const lander = page.locator(`${surface} [data-lander]`);
  const flies = (id) => page.waitForFunction((v) => document.querySelector("[data-surface] [data-lander]")?.value === v, id, { timeout: 30000 }).catch(async () => assert.fail(`the lander is ${await lander.inputValue()}, not ${id}`));
  await flies("design:sse.starship-parts.dunlin");
  await page.locator("[data-before-storm]").click();
  await page.locator("[data-put-at-site]").click();
  const form = page.locator("[data-add-construct]");
  await form.locator('[data-construct-group="fan.another-bug-hunt.samsa-vi-sites"]').click({ timeout: 30000 });
  assert.match(await form.innerText(), /From fan\.another-bug-hunt/, "it says which pack the set is from");
  await shot(page, "2-sites");
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 60000 }).catch(async () => assert.fail(`the sites did not go down: ${await form.innerText()}`));
  await page.waitForSelector(`${surface}[data-deck]:not([data-deck=''])`, { timeout: 60000 });
  await flies("design:sse.starship-parts.dunlin");
  await page.locator("[data-land]").click();
  await page.waitForSelector(`${surface}[data-phase='flying'], ${surface}[data-phase='down']`, { timeout: 60000 });
  if ((await page.locator(surface).getAttribute("data-phase")) === "flying") {
    // The storm's rough air rocks it on the way down: the kernel's ride reaches the picture.
    await page.waitForFunction(() => JSON.parse(document.querySelector("[data-surface]")?.getAttribute("data-film-now") ?? "{}").rock_deg > 0.05, undefined, { timeout: 60000 });
    await page.locator("[data-skip]").click();
  }
  await page.waitForSelector(`${surface}[data-phase='down']`, { timeout: 60000 });
  await page.waitForSelector(`${surface}[data-built]:not([data-built='0'])`, { timeout: 60000 });
  await shot(page, "3-landed");
  // The dam between the station and the radio tower holds its lake; the storm's water is not over it yet.
  assert.equal(await page.locator(surface).getAttribute("data-dams"), "1");
  console.log(`built in sight: ${await page.locator(surface).getAttribute("data-built")}`);
  // A drop ship made of a pack's own parts lands as itself: down on its belly, a few metres high, not a stack on its tail.
  await page.waitForSelector(`${surface}[data-lander-ship]`, { timeout: 60000 });
  assert.equal(await page.locator(surface).getAttribute("data-lander-ship"), "5");
  // The two ships put in orbit are on the system chart, going round Samsa VI.
  await page.locator("[data-take-off]").click();
  // A lander chosen by hand stays.
  await lander.selectOption("design:turnstone");
  await page.locator("[data-time='dusk']").click();
  assert.equal(await lander.inputValue(), "design:turnstone");
  await go(page, "system");
  await shot(page, "4-in-orbit");
  // Back at the world with nothing looked for, the drop ship in orbit is the one offered.
  await go(page, "surface");
  await page.locator(`${surface} [data-site-map]`).waitFor({ timeout: 60000 });
  await page.locator(`${surface} [data-site-map]`).click();
  await flies("design:sse.starship-parts.dunlin");
  // A postcard of a landing (TL8) flies it by itself, in the craft it was kept with, not the one now picked.
  const was = await page.evaluate(() => window.sse.where().record);
  const flew = await page.evaluate((b) => window.sse.drive("travel", { to: { ...b, site: { ...b.site, time: "dawn", lander: "turnstone" }, travel: { schema: "sse.approach/1", ends: "landing" } } }), was);
  assert.equal(flew.status, "done", JSON.stringify(flew));
  await page.waitForSelector(`${surface}[data-phase='flying']`, { timeout: 60000 }).catch(async () => assert.fail(`the postcard's landing does not fly: ${(await page.locator(surface).innerText()).slice(0, 400)}`));
  // A postcard taken on the way down is kept as that landing: pressed on the wall, it flies again.
  assert.equal((await page.evaluate(() => window.sse.drive("take_postcard", { then: "stay" }))).status, "done");
  await page.locator("[data-skip]").click();
  await page.waitForSelector(`${surface}[data-phase='down']`, { timeout: 60000 });
  await page.locator("[data-take-off]").click();
  assert.equal(await lander.inputValue(), "design:turnstone");
  await go(page, "postcards");
  await page.locator('[data-postcard-row="campaign"] [data-postcard-press]').first().click();
  await page.waitForSelector(`${surface}[data-phase='flying']`, { timeout: 60000 }).catch(() => assert.fail("a postcard taken on the way down does not fly its landing"));
  assert.equal(await page.evaluate(() => window.sse.where().record.site?.lander), "turnstone");
  await page.locator("[data-skip]").click();
  await page.waitForSelector(`${surface}[data-phase='down']`, { timeout: 60000 });
  // As the pack says: all of it is known to the game master alone, and the eye beside a name shows that one to the players.
  await go(page, "constructs");
  await desk(page, "Edit");
  const eye = (name) => page.locator("li:has([data-construct])").filter({ hasText: name }).locator("[data-known]").first();
  await eye(/the ship in the hills/).waitFor({ timeout: 60000 });
  for (const name of [/Heron Station/, /radio tower/, /the ship in the hills/]) assert.equal(await eye(name).getAttribute("data-known"), "gm_only", `${name} starts hidden`);
  await eye(/Heron Station/).locator("[data-known-eye]").click();
  await page.waitForFunction(() => [...document.querySelectorAll("li:has([data-construct])")].some((l) => /Heron Station/.test(l.textContent ?? "") && l.querySelector("[data-known]")?.getAttribute("data-known") === "known"), undefined, { timeout: 30000 });
  assert.equal(await eye(/the ship in the hills/).getAttribute("data-known"), "gm_only", "the ship in the hills stays hidden");
  await shot(page, "5-shown-to-players");
  // The pack's postcards are on the wall, each with its picture, and the ship's is drawn live where it is opened.
  await go(page, "postcards");
  const cards = page.locator('[data-postcard-row="set:fan.another-bug-hunt.postcards"] [data-postcard-tile]');
  await cards.first().waitFor({ timeout: 60000 });
  assert.equal(await cards.count(), 10, "the hidden one too: this is the game master's wall");
  assert.equal(await page.locator('[data-postcard-row="set:fan.another-bug-hunt.postcards"] [data-postcard-press] img').count(), 10, "each with its picture");
  await shot(page, "5-postcards");
  await cards.filter({ hasText: "The Metamorphosis" }).click();
  await page.locator("[data-postcard-drawn]").first().waitFor({ timeout: 90000 });
  await shot(page, "6-metamorphosis");
  assert.deepEqual(errors, [], `page errors: ${errors.join("; ")}`);
  await browser.close();
  console.log("bug-hunt.e2e: ok");
} finally {
  server.kill();
}
