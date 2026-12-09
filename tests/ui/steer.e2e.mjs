// Who steers a screen (PB3b), in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/steer.e2e.mjs [--screens <dir>]
// A screen joins; it is Theirs to begin with. Set Read only on the Switchboard, it says the GM is steering and takes
// no input. Drive it: the GM's chart opens and, as the GM selects bodies, the screen follows. Let go: it stays where it
// was left. Theirs again: the player has it back.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens, { settle: 600 });
const cardIs = (p, name) => p.waitForFunction((n) => document.querySelector("[data-view='sse.view.card'] article")?.getAttribute("aria-label") === n, name, { timeout: 15000 });

try {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const errors = [];
  const gm = await context.newPage();
  await gm.setViewportSize({ width: 1440, height: 1000 });
  collectErrors(gm, errors, "gm");
  await startAt(gm, base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await desk(gm, "Play");
  await go(gm, "switchboard"); // On Run the rail is folded into the view controls (three desks design 3.1).
  await gm.locator("[data-go-on-air]").click();
  const link = await gm.locator("[data-switchboard] [data-players-link]").getAttribute("data-players-link");
  const wall = await context.newPage();
  await wall.setViewportSize({ width: 1280, height: 860 });
  collectErrors(wall, errors, "wall");
  await wall.goto(`${link}&name=Wall`);
  await wall.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await cardIs(wall, "Tarn");
  const box = gm.locator("[data-switchboard] .screen", { hasText: "Wall" });
  await box.waitFor({ timeout: 15000 });
  const id = await box.getAttribute("data-screen");
  const steer = gm.locator(`[data-steer="screen:${id}"]`);
  assert.equal(await steer.getAttribute("data-steer-mode"), "theirs");
  assert.equal(await wall.locator("[data-read-only]").count(), 0);

  // Read only.
  await steer.click();
  await wall.locator("[data-steered]").waitFor({ timeout: 10000 });
  assert.equal(await wall.locator("main[data-read-only]").count(), 1);
  assert.equal(await wall.locator("section.ask").count(), 0, "a read-only screen asks nothing");

  // Drive it: the chart opens; the screen follows the GM's selection.
  await gm.locator(`[data-drive="screen:${id}"]`).click();
  await gm.locator("[role=button][aria-label^='Vault'] circle.hit").first().waitFor();
  assert.match(await gm.locator("header.bar [data-on-air]").innerText(), /You are driving Wall/);
  await gm.locator("[role=button][aria-label^='Vault'] circle.hit").first().click();
  await cardIs(wall, "Vault");
  await gm.locator("[role=button][aria-label^='Tarn'] circle.hit").first().click();
  await cardIs(wall, "Tarn");
  await shot(gm, "steer-driving-gm");
  await shot(wall, "steer-driving-wall");

  // Let go on the Switchboard; it stays where it was left.
  await gm.locator("header.bar [data-on-air]").click();
  await gm.locator("[data-switchboard]").waitFor();
  // The Switchboard draws its lines after it opens: wait for the driven one before counting (CI raced it, 29 Nov).
  await gm.locator("[data-line].driving").first().waitFor({ timeout: 10000 }).catch(() => {});
  assert.equal(await gm.locator("[data-line].driving").count(), 1, "the driven line is drawn in accent");
  await shot(gm, "steer-switchboard");
  await gm.locator("[data-switchboard] [data-driving] [data-let-go]").click();
  assert.equal(await gm.locator("[data-driving]").count(), 0);
  await gm.waitForTimeout(800);
  assert.equal(await wall.evaluate(() => document.querySelector("[data-view='sse.view.card'] article")?.getAttribute("aria-label")), "Tarn");

  // Theirs again.
  await steer.click();
  await wall.locator("[data-steered]").waitFor({ state: "detached", timeout: 10000 });

  // A role's heading sets all its screens.
  await gm.locator('[data-steer="role:table"]').click();
  await wall.locator("[data-steered]").waitFor({ timeout: 10000 });
  await gm.locator('[data-steer="role:table"]').click();
  await wall.locator("[data-steered]").waitFor({ state: "detached", timeout: 10000 });

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("steer e2e: ok");
} finally {
  server.kill();
}
