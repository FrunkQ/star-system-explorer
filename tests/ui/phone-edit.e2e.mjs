// Editing on a phone, in a real browser against the built shell (scripts/build-shell.sh first), as a first visit sees
// it (True). Usage: node tests/ui/phone-edit.e2e.mjs [--screens <dir>]
// From the guided walks' live check of 3 Dec 2026:
// - the ruler stays stuck to the foot of a phone's screen, so the system chart ends above it and anything scrolled
//   into view stops above it: no world sits under the ruler where a press can't reach it;
// - a phone has Undo and Redo (in More, since the tools column is hidden there);
// - after Undo the card shows the value put back as soon as the Undo has landed, not the undone one until a later
//   read comes back (in True that read waits seconds behind the surface reads).
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { desk } from "./nav.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2);
const si = args.indexOf("--screens");
const screens = si >= 0 ? args.splice(si, 2)[1] : null;
const port = 9600 + Math.floor(Math.random() * 90);
const base = `http://localhost:${port}/`;
const server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));
const shot = async (page, n) => {
  if (screens) (mkdirSync(screens, { recursive: true }), await page.screenshot({ path: `${screens}/${n}.png` }));
};
const MARS = '[data-address$="sys:sol/body:3"]';

try {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const gm = await ctx.newPage();
  const errors = [];
  gm.on("pageerror", (e) => errors.push(e.message));
  await gm.goto(base);
  await gm.waitForSelector('[data-door="sol"]:not([disabled])', { timeout: 30000 });
  await gm.locator('[data-door="sol"]').click();
  await gm.waitForSelector(MARS, { timeout: 90000 });

  // The chart ends above the stuck ruler; what is scrolled to stops above it.
  const [chart, ruler, pad] = await gm.evaluate(() => [
    document.querySelector(".area-chart").getBoundingClientRect().bottom,
    document.querySelector('footer[aria-label="Time"]').getBoundingClientRect().top,
    getComputedStyle(document.documentElement).scrollPaddingBottom,
  ]);
  assert.ok(chart <= ruler + 2, `the chart (to ${chart}) ends above the ruler (from ${ruler})`);
  assert.ok(parseFloat(pad) > 100, `scrolling stops above the ruler (scroll-padding-bottom ${pad})`);
  await shot(gm, "phone-chart-above-ruler");

  // An edit on the Edit desk, then Undo from More.
  await desk(gm, "Edit");
  await gm.locator(MARS).first().tap();
  const value = () => gm.locator('[data-handle="orbit"] .value').textContent();
  await gm.waitForFunction(() => /1\.52 AU/.test(document.querySelector('[data-handle="orbit"] .value')?.textContent ?? ""), null, { timeout: 60000 });
  await gm.locator('[data-handle="orbit"]').click();
  const strip = gm.locator('[data-strip="orbit"]');
  await strip.locator("[data-strip-figure]").click();
  const entry = strip.locator("[data-strip-entry]");
  await entry.fill("0.5 AU");
  await entry.press("Enter");
  await gm.waitForFunction(() => /0\.5 AU/.test(document.querySelector('[data-handle="orbit"] .value')?.textContent ?? ""), null, { timeout: 60000 });
  const more = gm.getByRole("button", { name: "More", exact: false }).first();
  await more.click();
  const undo = gm.locator("[data-more-undo]");
  await undo.waitFor({ state: "visible" });
  assert.equal(await gm.locator("[data-more-redo]").isDisabled(), true, "nothing to redo yet");
  await shot(gm, "phone-more-undo");
  await undo.click();
  // As soon as the Undo has landed (Redo comes alive), the card says the value it put back.
  await more.click();
  await gm.waitForFunction(() => document.querySelector("[data-more-redo]")?.disabled === false, null, { timeout: 60000 });
  const now = await value();
  assert.match(now, /1\.52 AU/, `the card shows the value Undo put back at once (it said "${now}")`);
  await gm.locator("[data-more-redo]").click();
  await gm.waitForFunction(() => /0\.5 AU/.test(document.querySelector('[data-handle="orbit"] .value')?.textContent ?? ""), null, { timeout: 60000 });
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("phone edit e2e: ok");
} finally {
  server.kill();
}
