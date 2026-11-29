// Ships on the chart (track TV, TV5) in a real browser, against the built shell (scripts/build-shell.sh first). The
// spaceflight history pack is served from store-packs/sol-today as the front door's `?spaceflight=` folder, and Roll
// call moves the campaign clock to 1 March 1985: Voyager 2 is between Saturn and Uranus. On Chart 2D it is drawn as a
// mark among the pack's craft; pressing it follows it and its track is drawn (ink behind the date, pencil ahead, flyby
// marks); on Chart 3D it is
// drawn too. No position is checked here: the kernel's tests pin those. Only that the chart draws what it is given.
// Usage: node tests/ui/ships.e2e.mjs [--screens DIR]
import "./chart-first.mjs";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { go, pinClock } from "./nav.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const PACK = "store-packs/sol-today";
if (!existsSync(join(PACK, "logs/index.json"))) {
  console.log("ships e2e: no logs/index.json in the pack; nothing to check");
  process.exit(0);
}
const args = process.argv.slice(2);
const si = args.indexOf("--screens");
const screens = si >= 0 ? args[si + 1] : null;
if (screens) mkdirSync(screens, { recursive: true });
const shot = async (page, n) => screens && (await page.screenshot({ path: `${screens}/${n}.png` }));
const port = 9700 + Math.floor(Math.random() * 200);
const server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));

let failed = false;
try {
  const browser = pinClock(await chromium.launch());
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route((u) => u.pathname.startsWith("/sol-today/"), async (route) => {
    const rel = new URL(route.request().url()).pathname.slice("/sol-today/".length);
    const file = join(PACK, rel);
    if (!rel || rel.includes("..") || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    await route.fulfill({ status: 200, contentType: "application/json", body: readFileSync(file) });
  });
  await page.goto(`http://localhost:${port}/?spaceflight=/sol-today/`);
  const panel = page.locator("[data-rollcall]");
  await panel.waitFor({ timeout: 60000 });
  // The door turns the screen to the chart when it finishes opening the Solar System; wait for that, then come back.
  await page.locator('.area-chart .body[aria-label^="Jupiter"]').first().waitFor({ timeout: 90000 });
  await go(page, "rollcall");
  await panel.waitFor({ timeout: 30000 });
  await panel.locator("[data-rollcall-date]").click();
  await panel.locator("[data-rollcall-type]").fill("1 March 1985");
  await panel.locator("[data-rollcall-type]").press("Enter");
  await page.waitForFunction(() => document.querySelector("[data-rollcall-date]")?.textContent?.trim() === "1 March 1985", null, { timeout: 30000 });

  await go(page, "system");
  const layer = page.locator(".area-chart g.ships");
  await layer.waitFor({ state: "attached", timeout: 30000 });
  // Voyager 2 is drawn among the pack's craft; with this many flying, only the one followed draws its track. Pressing it
  // selects it, like a world, and its track comes: the flown part in ink and the plan ahead, its flybys marked.
  const v2 = page.locator('.area-chart [data-ship="voyager-2"]');
  await v2.waitFor({ state: "attached", timeout: 60000 });
  await shot(page, "chart-2d-1985-pack-craft");
  await v2.dispatchEvent("pointerdown");
  await page.waitForFunction(() => document.querySelector('.area-chart [data-ship="voyager-2"]')?.getAttribute("aria-pressed") === "true", null, { timeout: 5000 });
  await page.locator('.area-chart [data-track="voyager-2"] path').first().waitFor({ state: "attached", timeout: 30000 });
  const pens = await page.locator('.area-chart [data-track="voyager-2"] path').evaluateAll((ps) => ps.map((p) => p.getAttribute("data-pen")));
  assert.ok(pens.includes("ink"), `ink behind the date: ${pens}`);
  assert.ok((await page.locator('.area-chart [data-track="voyager-2"] [data-mark="flyby"]').count()) >= 2, "flybys marked");
  // Its card says what the kernel says of it, in words.
  const card = page.locator('[data-ship-card="voyager-2"]');
  await card.waitFor({ timeout: 10000 });
  assert.match(await card.textContent(), /From the star.*AU/s);
  // Not every pack craft has a track: only the followed one, so the chart is not a tangle.
  assert.ok(Number(await layer.getAttribute("data-tracks")) <= 12, "a few tracks, not one per craft");
  await shot(page, "chart-2d-1985-voyager-2-followed");

  // Chart 3D draws it too (a pin over the scene).
  await page.getByRole("button", { name: "3D", exact: true }).first().click();
  await page.locator("[aria-roledescription='3D chart']").waitFor({ timeout: 30000 });
  await page.locator('.ship-pin[data-ship="voyager-2"]').first().waitFor({ state: "attached", timeout: 30000 });
  await page.waitForTimeout(1500);
  await shot(page, "chart-3d-1985-voyager-2");

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("ships e2e: ok");
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
