// Constructs on the ground (CP1, CP2, GC1 to GC3) in a real browser, against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/ground-built.e2e.mjs [--screens <dir>]. On the ground on Earth the game master presses "Put
// something here": the landing pad goes down as a construct built to its design, at a new place on the map; three
// wrecks are scattered near it in one press; all stand in the picture and one Undo takes the wrecks away together.
// Then a landing at the pad's place comes down on its deck, and with the sound on the place itself is heard.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 1500 });
const surface = "[data-surface]";

try {
  const browser = await chromium.launch();
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(gm);
  await startAt(gm, server.base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await go(gm, "system");
  await more(gm, "Start sheet");
  await gm.locator('[data-door="sol"]').click();
  await gm.locator('.area-chart .body[aria-label^="Earth"]').first().locator(".hit").click({ timeout: 30000 });
  await go(gm, "surface");
  // A gentle place on land, not a named one: many of those are peaks and deeps.
  const map = gm.locator(`${surface} [data-site-map]`);
  await map.waitFor({ timeout: 60000 });
  const box = await map.boundingBox();
  await map.click({ position: { x: ((-98 + 180) / 360) * box.width, y: ((90 - 38) / 180) * box.height } });
  const land = async () => {
    await gm.waitForSelector(`${surface}:not([data-verdict=''])`, { timeout: 30000 });
    await gm.locator("[data-land]").click();
    await gm.waitForSelector(`${surface}[data-phase='flying'], ${surface}[data-phase='down']`, { timeout: 30000 });
    if ((await gm.locator(surface).getAttribute("data-phase")) === "flying") await gm.locator("[data-skip]").click();
    await gm.waitForSelector(`${surface}[data-phase='down']`);
  };
  await land();

  const form = gm.locator("[data-add-construct]");
  const put = async (design, fill = async () => {}) => {
    await gm.locator("[data-put-here]").click();
    await form.locator(`[data-construct-design="${design}"]`).click({ timeout: 30000 });
    await fill();
    await form.locator("[data-construct-add]").click();
    await form.waitFor({ state: "hidden", timeout: 30000 }).catch(async () => assert.fail(`adding ${design}: ${await form.innerText()}`));
  };
  const standing = (n) => gm.waitForSelector(`${surface}[data-built='${n}']`, { timeout: 30000 }).catch(async () => (await shot(gm, "failed"), assert.fail(`${n} should stand here, not ${await gm.locator(surface).getAttribute("data-built")}; ${errors.join("; ")}`)));
  await put("landing-pad", async () => {
    await shot(gm, "1-put-here");
    await form.locator("[data-construct-name]").fill("Port Ada");
  });
  await standing(1);
  await shot(gm, "2-pad");
  // The air plant a hundred metres or so north of the pad, by its own latitude.
  await put("air-plant", async () => {
    const lat = form.locator("[data-construct-lat]");
    await lat.fill(String(Number(await lat.inputValue()) + 0.001));
  });
  await standing(2);
  await put("ground-base", async () => {
    await form.locator("[data-construct-wrecked]").check();
    await form.locator("[data-construct-many]").fill("3");
    await form.locator("[data-construct-spread]").fill("0.4");
  });
  await standing(5);
  await shot(gm, "3-scattered");
  await gm.keyboard.press("Control+z");
  await standing(2);

  // The pad is a place on the map, and coming back to it lands on its deck.
  await gm.locator("[data-map-open]").click();
  const row = gm.locator("[data-surface-map] [data-poi-row]", { hasText: "Port Ada" });
  await row.first().waitFor({ timeout: 60000 });
  await row.first().click();
  await gm.waitForSelector(`${surface}[data-deck='Port Ada']`, { timeout: 60000 });
  await gm.waitForSelector(`${surface}[data-phase='down'][data-arrive='ground']`, { timeout: 60000 });
  await gm.locator("[data-take-off]").click();
  await land();
  assert.match(await gm.locator(surface).innerText(), /the deck of Port Ada is level/, "the landing is judged on the deck");
  await shot(gm, "4-on-the-pad");

  // The place is heard with nothing asked for: whatever falls, blows or is still there (AS4, FS2).
  assert.equal(await gm.locator(".sound").getAttribute("data-started"), "true", "sound is on by default");
  await gm.locator(".sound .toggle").click();
  await gm.getByLabel("Captions").check();
  await gm.keyboard.press("Escape");
  await gm.waitForFunction(() => /quiet here|wind|metal|rain|drizzle|thunder/i.test(document.querySelector(".sound .caption")?.textContent ?? ""), undefined, { timeout: 30000 });
  assert.deepEqual(errors, [], `page errors: ${errors.join("; ")}`);
  await browser.close();
  console.log("ground-built.e2e: ok");
} finally {
  server.kill();
}
