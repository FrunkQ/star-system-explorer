// Add by hand, first cut (parity P5a: "a test system can be made from nothing: place a system, add its planets, park a
// ship, all by pointer"), in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/by-hand.e2e.mjs [--screens <dir>]
// On the Edit desk, with the Traveller pack stacked for its stock ships and stations: Your systems shows an empty map;
// a press places a new system there, grown round a Sun-like star, and it joins the map by name; "Add near here" puts its
// star alone four parsecs away; the new system opens; the chart's "Put a ship or station here" ghost is dropped round the
// star, a station picked, and the chart draws it; on Edit the system the construct page offers the same picker.
import "./chart-first.mjs";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { desk, go } from "./nav.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2);
const si = args.indexOf("--screens");
const screens = si >= 0 ? args.splice(si, 2)[1] : null;
const port = 9700 + Math.floor(Math.random() * 90);
const server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));

try {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const shot = async (n, sel) => {
    if (!screens) return;
    mkdirSync(screens, { recursive: true });
    if (sel) await page.locator(sel).first().screenshot({ path: `${screens}/${n}.png` });
    else await page.screenshot({ path: `${screens}/${n}.png` });
  };
  await page.goto(`http://localhost:${port}/#chart`);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await go(page, "packs");
  const packs = page.locator("[role=region][aria-label=Packs]");
  await packs.getByRole("button", { name: "Add the Traveller pack" }).click();
  await packs.locator("[aria-label=Proposal]").getByRole("button", { name: "Accept" }).click();
  await page.waitForFunction(() => [...document.querySelectorAll("[data-pack]")].some((e) => e.dataset.pack === "sse.traveller"));
  await go(page, "system");
  await desk(page, "Edit");

  // Your systems: the map shows even with nothing placed, so the first system can be put on it.
  await page.evaluate(() => (location.hash = "#chart/galaxy~systems"));
  const ys = page.locator(".ys");
  await ys.locator("[data-place-system]").waitFor({ timeout: 30000 });
  const map = ys.locator("figure.map svg");
  await map.waitFor();
  await ys.locator("[data-place-system]").click();
  await ys.locator("[data-place-armed]").waitFor();
  const box = (await map.boundingBox());
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.4);
  await ys.locator("[data-place-ghost]").waitFor();
  await page.mouse.down();
  await page.mouse.up();
  const form = ys.locator("[data-place-form]");
  await form.waitFor();
  const x = Number(await form.locator("[data-place-x]").inputValue());
  const y = Number(await form.locator("[data-place-y]").inputValue());
  assert.ok(x > 0 && y > 0, `pressed right of and above the middle: ${x}, ${y}`);
  await form.locator("[data-place-name]").fill("Hand Made");
  await form.locator('[data-place-star="1"]').click();
  await shot("1-place-form", ".ys");
  await form.locator("[data-place-grow]").click();
  await ys.locator("[data-placed-note]", { hasText: "Hand Made" }).waitFor({ timeout: 60000 });
  await ys.locator("svg a.sys", { hasText: "Hand Made" }).waitFor({ timeout: 30000 });

  // Add near here: its star alone, four parsecs across.
  const row = ys.locator("li", { has: page.locator("b", { hasText: "Hand Made" }) }).first();
  await row.locator("[data-add-near]").click();
  await form.waitFor();
  await form.locator("[data-place-name]").fill("Lone Ember");
  await form.locator("[data-place-distance]").fill("4");
  await form.locator("[data-place-distance]").dispatchEvent("change");
  await form.locator('[data-place-star="0.3"]').click();
  await form.locator("[data-place-alone]").click();
  await ys.locator("svg a.sys", { hasText: "Lone Ember" }).waitFor({ timeout: 60000 });
  assert.equal(await ys.locator("svg a.sys").count(), 2, "both on the map");
  await page.waitForTimeout(400);
  await shot("2-two-placed", ".ys");

  // Open the grown one, and put a station round its star with the chart's ghost.
  await ys.locator("svg a.sys", { hasText: "Hand Made" }).click();
  await page.locator(".area-chart .body").first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Put a ship or station here" }).click();
  await page.locator('[data-add-note="construct"]').waitFor();
  const chart = page.locator(".area-chart svg").first();
  const cb = await chart.boundingBox();
  await page.mouse.move(cb.x + cb.width * 0.5 + 60, cb.y + cb.height * 0.5 - 140);
  await page.locator('[data-add-ghost="construct"]').waitFor();
  await page.mouse.down();
  await page.mouse.up();
  const dlg = page.locator("[data-construct-dialog] [data-add-construct]");
  await dlg.waitFor();
  assert.ok(Number(await dlg.locator("[data-construct-au]").inputValue()) > 0, "the distance the ghost said");
  const station = dlg.locator("[data-construct-template]").first();
  await station.click();
  await dlg.locator("[data-construct-name]").fill("Hand Port");
  await shot("3-construct-picker");
  await dlg.locator("[data-construct-add]").click();
  await page.locator("[data-clip-note]", { hasText: "Put Hand Port" }).waitFor({ timeout: 30000 });
  await page.waitForFunction(() => Number(document.querySelector(".ships")?.getAttribute("data-ships")) >= 1, null, { timeout: 30000 });
  await page.waitForTimeout(500);
  await shot("4-station-on-chart");

  // Edit the system: the construct page is the same picker, round the star or at a world.
  await go(page, "system-edit");
  await page.locator("[data-strip-construct]").click();
  const where = page.locator("[data-construct-where]");
  await where.waitFor();
  assert.ok((await where.locator("option").count()) > 1, "round the star, or at one of its worlds");
  await page.locator("[data-system-edit] [data-add-construct] [data-construct-template]").first().waitFor();
  await shot("5-system-edit-construct", "[data-system-edit]");

  assert.deepEqual(errors, [], errors.join("\n"));
  await browser.close();
  console.log("by-hand e2e: ok");
} finally {
  server.kill();
}
