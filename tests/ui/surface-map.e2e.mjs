// NAV1 in a real browser, against the built shell (scripts/build-shell.sh first). Usage: node tests/ui/surface-map.e2e.mjs
// [--screens <dir>]. On the ground, the map: add the sample system, land on Earth, open Map; the world's points and
// the region scan round the place show (the scan in the background, the ground still drawing); you are marked on it;
// Around here and the world both draw; pressing a point takes you there on the ground, and the time it takes is printed
// (a record, never a gate: Alex 2 Dec, speed targets are soft).
import "./chart-first.mjs";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { go, more } from "./nav.mjs";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2);
const si = args.indexOf("--screens");
const screens = si >= 0 ? args.splice(si, 2)[1] : null;
const port = 9700 + Math.floor(Math.random() * 90);
const base = `http://localhost:${port}/`;
const server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));
const shot = async (page, n) => {
  if (screens) (mkdirSync(screens, { recursive: true }), await page.screenshot({ path: `${screens}/${n}.png` }));
};
const attr = (page, a) => page.locator("[data-surface]").getAttribute(a);

try {
  const browser = await chromium.launch();
  const errors = [];
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  gm.on("pageerror", (e) => errors.push(e.message));
  await gm.goto(base + "#chart");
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

  // Land at a peak and skip the descent.
  await gm.waitForSelector("[data-surface] [data-landmark-row^='peak']", { timeout: 30000 });
  await gm.locator("[data-landmark-row^='peak']").first().click();
  await gm.waitForSelector("[data-surface]:not([data-verdict=''])", { timeout: 15000 });
  await gm.locator("[data-land]").click();
  await gm.waitForSelector("[data-surface][data-phase='flying'], [data-surface][data-phase='down']", { timeout: 30000 });
  if ((await attr(gm, "data-phase")) === "flying") await gm.locator("[data-skip]").click();
  await gm.waitForSelector("[data-surface][data-phase='down']");
  const landedAt = await attr(gm, "data-site");

  // The map: points arrive (the register at once, the region scan in the background), you are on it.
  await gm.locator("[data-map-open]").click();
  await gm.waitForSelector("[data-surface-map]");
  await gm.waitForSelector("[data-map-eye]");
  const t0 = Date.now();
  await gm.waitForFunction(() => !document.querySelector("[data-surface-map]")?.hasAttribute("data-map-scanning"), null, { timeout: 60000 });
  console.log(`region scan round the landing: done within ${Date.now() - t0} ms of the map opening`);
  await shot(gm, "nav1-map-around");
  await gm.locator("[data-map-world]").click();
  await gm.waitForSelector("[data-surface-map][data-map-view='world']");
  const points = Number(await gm.locator("[data-surface-map]").getAttribute("data-map-points"));
  assert.ok(points >= 3, `the world's points on the map: ${points}`);
  assert.ok((await gm.locator("[data-surface-map] [data-poi]").count()) >= 3, "points pinned on the world map");
  await shot(gm, "nav1-map-world");

  // Press a point far from here: the place changes to it.
  const row = gm.locator("[data-surface-map] [data-poi-row]").nth(1);
  const t1 = Date.now();
  await row.click();
  await gm.waitForFunction((was) => document.querySelector("[data-surface]")?.getAttribute("data-site") !== was, landedAt, { timeout: 20000 });
  console.log(`press to new site: ${Date.now() - t1} ms (${landedAt} -> ${await attr(gm, "data-site")})`);
  // With the way down's ground arrival the press stands you there with no descent; time it while it is in hand.
  if (await gm.locator("[data-surface][data-arrive]").count()) {
    await gm.waitForSelector("[data-surface][data-arrived]", { timeout: 60000 });
    console.log(`press to standing on the ground there: ${Date.now() - t1} ms`);
    assert.equal(await attr(gm, "data-phase"), "down");
  }
  await gm.waitForTimeout(800);
  await shot(gm, "nav1-after-press");
  assert.deepEqual(errors, [], `page errors: ${errors.join("; ")}`);
  await browser.close();
  console.log("surface-map.e2e: ok");
} finally {
  server.kill();
}
