// Galaxies named like stars and planets (GZM1), against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/galaxy-names.e2e.mjs [--screens <dir>]
// On the Edit desk our own galaxy is named in the Name field of its card on the Halo cells screen: the card, the cell
// and the place line take the name, the galaxy chart goes by it, Undo takes it back, and there an emptied field puts
// "Our galaxy" back. On Explore, where nothing is kept, there is no field.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, level } from "./nav.mjs";
import { chromium, cli, collectErrors, drive, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens);
const NAME = "The Long River";

try {
  const browser = await chromium.launch();
  const errors = [];
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  collectErrors(page, errors);
  await startAt(page, server.base);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
  await go(page, "cells");
  const clu = page.locator(".clu.cells");
  await clu.locator("[data-is-home]").waitFor({ timeout: 60000 });
  assert.equal(await clu.locator("[data-galaxy-name]").count(), 0, "Explore keeps nothing, so it names nothing");
  await desk(page, "Edit");
  const says = (sel, text) => page.waitForFunction(([s, t]) => document.querySelector(s)?.textContent?.trim() === t, [sel, text], { timeout: 60000 });

  const field = page.locator("[data-galaxy-name] input");
  await field.waitFor({ timeout: 60000 });
  await field.fill(NAME);
  await field.press("Enter");
  await says(".clu.cells .ledger h3", NAME);
  await says(".clu.cells [data-cell-name]", `${NAME} neighbourhood`);
  await page.locator("nav.place .lv[data-level=galaxy]", { hasText: NAME }).waitFor({ timeout: 60000 });
  await shot(page, "1-named");

  // The galaxy's own chart goes by it.
  await level(page, "galaxy");
  await says("[data-info-panel] .name", NAME);
  await says("nav.place h1", NAME);
  await shot(page, "2-chart");
  // Undone like any edit, then given again and emptied.
  await drive(page, "undo");
  await says("[data-info-panel] .name", "Our galaxy");
  await field.fill(NAME);
  await field.press("Enter");
  await says("[data-info-panel] .name", NAME);
  await field.fill("");
  await field.press("Enter");
  await says("[data-info-panel] .name", "Our galaxy");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("galaxy names e2e: ok");
} finally {
  server.kill();
}
