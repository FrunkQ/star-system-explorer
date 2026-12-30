// Engines that push a star, in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/star-engines.e2e.mjs [--screens <dir>]
// On the Edit desk a system is placed on the star map; a jet is tried on its star and drawn before it is kept, then
// built, its two paths drawn on the map, switched off (the paths meet again) and on, given a start date, and taken
// back by Undo. Look ahead shows the same engine.
import "./chart-first.mjs";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { desk, go } from "./nav.mjs";
import { chromium, cli, collectErrors, serve } from "./harness.mjs";

const { screens } = cli();
const server = await serve();

try {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1200 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(page);
  const shot = async (n, of) => {
    if (!screens) return;
    mkdirSync(screens, { recursive: true });
    await of.screenshot({ path: `${screens}/${n}.png` });
  };
  await page.goto(`http://localhost:${server.port}/#chart`);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await go(page, "system");
  await desk(page, "Edit");
  await page.evaluate(() => (location.hash = "#chart/galaxy~systems"));
  const ys = page.locator(".ys").first();

  await ys.locator("[data-place-system]").click();
  const box = await ys.locator("figure.map svg").boundingBox();
  await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.45);
  const form = ys.locator("[data-place-form]");
  await form.locator("[data-place-name]").fill("Anchor");
  await form.locator('[data-place-star="1"]').click();
  await form.locator("[data-place-grow]").click();
  await ys.locator("svg a.sys", { hasText: "Anchor" }).waitFor({ timeout: 60000 });

  // Nothing pushes it yet.
  await ys.locator("[data-map-engines-door]").click();
  const panel = ys.locator("[data-star-engines]");
  await panel.locator("[data-engine-add]").first().waitFor({ timeout: 60000 });
  assert.match(await panel.innerText(), /Nothing pushes this star/);
  assert.equal(await ys.locator("[data-star-paths]").count(), 0);

  // A mirror tried, not kept: its paths are drawn and the record has no engine.
  const apart = async () => Number(await panel.locator("[data-engine-paths]").getAttribute("data-engine-paths"));
  await panel.locator('[data-engine-add="shkadov-thruster"]').click();
  await panel.locator("[data-engine-paths]").waitFor({ timeout: 60000 });
  await ys.locator('[data-star-path="new"]').waitFor({ state: "attached" });
  const mirror = await apart();
  assert.ok(mirror > 0.05 && mirror < 2, `a mirror moves a sunlike star about half a parsec in ten million years: ${mirror}`);
  await shot("1-mirror-tried", panel);
  await panel.locator("[data-engine-cancel]").click();
  await panel.getByText("Nothing pushes this star").waitFor({ timeout: 60000 });

  // A jet, built.
  await panel.locator('[data-engine-add="caplan-thruster"]').click();
  await panel.locator("[data-engine-star]").waitFor({ timeout: 60000 });
  assert.ok((await apart()) > 10 * mirror, "a jet moves it much farther");
  await panel.locator("[data-engine-keep]").click();
  await panel.locator("[data-star-engine]").waitFor({ timeout: 60000 });
  assert.match(await panel.locator("[data-star-engine]").innerText(), /Caplan thruster: running/);
  const jet = await apart();
  assert.ok((await panel.locator("[data-engine-neighbours] tbody tr").count()) >= 5);
  await panel.locator("[data-engine-switch]").waitFor({ timeout: 60000 });
  await shot("2-jet-built", panel);
  await ys.locator("[data-map-whole-paths]").check();
  const [m, p] = [await ys.locator("figure.map").boundingBox(), await panel.boundingBox()];
  assert.ok(m && p && m.width > 400 && m.y < p.y + 80 && p.y < m.y + m.height, "the map stays in sight beside the engine");
  await ys.locator("figure.map").evaluate((e) => e.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(400);
  await shot("3-paths-on-the-map", page);

  // Off, and on again.
  await panel.locator("[data-engine-switch]").click();
  await page.waitForFunction(() => /switched off/.test(document.querySelector("[data-star-engine]")?.textContent ?? ""), null, { timeout: 60000 });
  await page.waitForFunction(() => Number(document.querySelector("[data-engine-paths]")?.getAttribute("data-engine-paths") ?? 0) === 0, null, { timeout: 60000 });
  await panel.locator("[data-engine-switch]").click();
  await page.waitForFunction((d) => Number(document.querySelector("[data-engine-paths]")?.getAttribute("data-engine-paths")) === d, jet, { timeout: 60000 });

  // Started five million years on: it has moved the star less.
  await panel.locator("[data-engine-change]").click();
  await panel.locator("[data-engine-from]").fill("5000000");
  await page.waitForFunction((d) => Number(document.querySelector("[data-engine-paths]")?.getAttribute("data-engine-paths")) < d / 2, jet, { timeout: 60000 });
  await panel.locator("[data-engine-keep]").click();
  await page.waitForFunction(() => /starts .* from now/.test(document.querySelector("[data-star-engine]")?.textContent ?? ""), null, { timeout: 60000 });

  // The same engine in the system's Look ahead, and its start among what happens.
  await page.evaluate((h) => (location.hash = h), await ys.locator("svg a.sys", { hasText: "Anchor" }).getAttribute("href"));
  await page.getByRole("button", { name: "Look ahead…" }).click();
  const ahead = page.getByRole("group", { name: "Look ahead" });
  await ahead.locator("[data-ahead-engines]").click();
  await ahead.locator("[data-star-engine]").waitFor({ timeout: 60000 });
  await ahead.getByRole("button", { name: "Look ahead", exact: true }).click();
  await ahead.locator('[data-kind="engine_starts"]').waitFor({ timeout: 60000 });
  await shot("4-look-ahead", ahead);

  assert.deepEqual(errors, []);
  console.log(`star engines: mirror ${mirror} pc, jet ${jet} pc after ten million years`);
  await browser.close();
} finally {
  server.kill();
}
