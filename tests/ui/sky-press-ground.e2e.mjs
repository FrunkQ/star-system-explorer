// Y5j in a real browser, against the built shell (scripts/build-shell.sh first). Usage: node
// tests/ui/sky-press-ground.e2e.mjs [chromium] [--screens <dir>]. On Earth's ground in True at night, a press on a star
// opens the one sky card (name, colour, distance, uncharted) and writes nothing; the HUD's "Worlds in the sky" tick
// names the system's worlds that are up, and turning it off takes the names away.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more, view } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens);

try {
  const browser = await chromium.launch();
  const errors = [];
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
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
  await go(gm, "surface");
  const map = gm.locator("[data-site-map]");
  await map.waitFor({ timeout: 30000 });
  const mb = await map.boundingBox();
  await map.click({ position: { x: ((75.97 + 180) / 360) * mb.width, y: ((90 - 10.5) / 180) * mb.height } });
  await gm.waitForSelector("[data-surface]:not([data-verdict=''])", { timeout: 15000 });
  const off = () => gm.evaluate(() => ["flying", "down"].includes(document.querySelector("[data-surface]")?.getAttribute("data-phase") ?? ""));
  for (let i = 0; i < 6 && !(await off()); i++) {
    if (await gm.locator("[data-land]:not([disabled])").count()) await gm.locator("[data-land]").click();
    await gm.waitForFunction(() => ["flying", "down"].includes(document.querySelector("[data-surface]")?.getAttribute("data-phase") ?? ""), null, { timeout: 10000 }).catch(() => {});
  }
  if ((await gm.locator("[data-surface]").getAttribute("data-phase")) === "flying") await gm.locator("[data-skip]").click();
  await gm.waitForSelector("[data-surface][data-phase='down']", { timeout: 30000 });
  await view(gm, "View style", "True");
  await gm.waitForSelector("[data-surface][data-look='true']");
  // The darkest hour, and the sky's stars read.
  let darkest = { at: 0, exposure: 0 };
  for (let h = -12; h <= 12; h += 2) {
    await gm.locator("[data-hour]").fill(String(h));
    await gm.waitForTimeout(150);
    const e = Number(await gm.locator("[data-surface]").getAttribute("data-exposure"));
    if (e > darkest.exposure) darkest = { at: h, exposure: e };
  }
  await gm.locator("[data-hour]").fill(String(darkest.at));
  await gm.waitForFunction(() => Number(document.querySelector("[data-surface]")?.getAttribute("data-stars") ?? 0) > 100, null, { timeout: 120000 });
  // The walker looks at the horizon: the top of the picture is sky.
  const ground = gm.locator("[data-ground]");
  const gb = await ground.boundingBox();
  await gm.waitForTimeout(1500);
  await shot(gm, "y5j-ground-night");
  const hash0 = await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash");

  // Press across the sky on a grid until a press lands on a star: the card opens by it.
  let found = false;
  for (let y = 30; y < gb.height * 0.4 && !found; y += 12)
    for (let x = 30; x < gb.width - 30 && !found; x += 12) {
      await ground.click({ position: { x, y } });
      found = (await gm.locator("[data-ground] [data-sky-card]").count()) > 0;
    }
  assert.ok(found, "a press on the ground's sky opened a card");
  const card = gm.locator("[data-ground] [data-sky-card]");
  const kind = await card.getAttribute("data-sky-card");
  const text = await card.innerText();
  console.log(`card (${kind}): ${text.replace(/\s+/g, " ")}`);
  if (kind === "star") {
    assert.match(text, /(blue|white|yellow|orange|red)[a-z-]* [OBAFGKM] star/, "the star's colour");
    assert.match(text, /light years|ly|parsec|pc/, "the star's distance");
    assert.equal(await card.locator("[data-sky-charted]").getAttribute("data-sky-charted"), "uncharted");
  }
  assert.equal(await gm.locator("[data-ground] [data-sky-mark]").count(), 1, "a target on the pressed light");
  await shot(gm, "y5j-ground-star-card");
  assert.equal(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), hash0, "a press keeps nothing");
  await card.getByRole("button", { name: "Close" }).click();
  assert.equal(await gm.locator("[data-ground] [data-sky-card]").count(), 0);

  // The HUD's worlds-in-the-sky tick: on, the worlds that are up are named; off, none.
  await view(gm, "HUD", "On");
  const tick = gm.locator("[data-hud-element='sky-names']");
  // Choosing On closes the Show menu: open it again for the ticks.
  if (!(await tick.isVisible())) await gm.locator("[data-view-controls] [data-view-more]").first().click();
  await tick.waitFor({ state: "visible", timeout: 15000 });
  if (!(await tick.isChecked())) await tick.check();
  // The worlds of the system in this sky, and which are above the horizon.
  const worlds = (await ground.getAttribute("data-sky-worlds")) ?? "";
  console.log(`worlds in the sky: ${worlds}`);
  assert.ok(worlds.length > 0, "the Solar System's worlds are in Land's sky");
  // Look round the whole sky at a few heights (up, then down past the start): a world that is up is named on the way.
  const drag = async (dx, dy) => {
    const b = await ground.boundingBox();
    const x0 = b.x + b.width / 2;
    const y0 = b.y + b.height / 2;
    await gm.mouse.move(x0, y0);
    await gm.mouse.down();
    await gm.mouse.move(x0 + dx, y0 + dy, { steps: 4 });
    await gm.mouse.up();
    await gm.waitForTimeout(150);
  };
  let named = 0;
  for (const dy of [0, -110, -110, -110, 440, 110, 110]) {
    if (named) break;
    await drag(0, dy);
    for (let k = 0; k < 24 && !named; k++) {
      await drag(150, 0);
      named = await gm.locator("[data-ground] [data-sky-name]").count();
    }
  }
  console.log(`worlds named: ${named} ${await gm.locator("[data-ground] [data-sky-name]").allInnerTexts()}`);
  await shot(gm, "y5j-ground-world-names");
  if (worlds.includes(":up")) assert.ok(named > 0, "a world that is up is named in the night sky");
  if (!(await tick.isVisible())) await gm.locator("[data-view-controls] [data-view-more]").first().click();
  await tick.uncheck();
  await gm.waitForTimeout(200);
  assert.equal(await gm.locator("[data-ground] [data-sky-name]").count(), 0, "the tick off takes the names away");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("sky press on the ground: ok");
} finally {
  server.kill();
}
