// A course in full, in a real browser, against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/route.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// Route stopped being a screen of its own (FL1): its chart, burns and figures are a course's "In full" in the flight
// computer on Voyages, which plans with the same kernel op. On Kestrel's chart the computer offers courses to the
// next world out; "In full" draws the chosen one large in the star's frame with its burns, dates every burn from the
// campaign's now, and says the light delay home and why it is as hard as it is. Another course's "In full" replaces
// it; "Less" closes it. Night chart and phone (no sideways scroll, with a course open) are checked too.
import "./chart-first.mjs";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { go, more } from "./nav.mjs";
import { createRequire } from "node:module";

const { chromium, firefox, webkit } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2);
const si = args.indexOf("--screens");
const screens = si >= 0 ? args.splice(si, 2)[1] : null;
const engines = args.length ? args : ["chromium"];
const port = 9700 + Math.floor(Math.random() * 90);
const base = `http://localhost:${port}/`;
const server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));
const shot = async (page, n, full = false) => {
  if (screens) (mkdirSync(screens, { recursive: true }), await page.screenshot({ path: `${screens}/${n}.png`, fullPage: full }));
};

/** Voyages open, the flight computer's offered courses listed; returns the computer. */
async function computer(page) {
  await page.goto(base + "#chart");
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
  await go(page, "voyages");
  const fc = page.locator(".insys [data-flight-computer]");
  await fc.locator("[data-course][data-offered='true'] [data-course-open]").first().waitFor({ timeout: 90000 });
  return fc;
}

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
    gm.on("pageerror", (e) => errors.push(e.message));
    const fc = await computer(gm);
    const opens = fc.locator("[data-course][data-offered='true'] [data-course-open]");
    const first = await opens.first().getAttribute("data-course-open");
    await opens.first().click();
    const detail = fc.locator("[data-course-detail]");
    await detail.waitFor({ timeout: 10000 });
    assert.equal(await detail.count(), 1, "one course in full at a time");
    assert.equal(await opens.first().getAttribute("aria-expanded"), "true");
    assert.ok(((await detail.locator("svg.big path.track").getAttribute("d")) ?? "").length > 100, "the course is drawn large");
    assert.ok((await detail.locator("svg.big circle.burn").count()) >= 1, "its burns are marked");
    assert.ok((await detail.locator("svg.big ellipse.orbit").count()) >= 2, "the system's orbits behind it");
    const burns = await detail.locator("[data-burns] li").allInnerTexts();
    assert.ok(burns.length >= 1 && burns.every((b) => /(now|in .+|ago):? .+km\/s/.test(b)), `every burn dated from now: ${burns.join(" | ")}`);
    assert.match(await detail.locator("[data-light-delay]").innerText(), /\d+ (second|min|hour|day|year)/);
    assert.ok((await detail.locator("[data-why] li").count()) >= 1, "why it is as hard as it is");
    await shot(gm, "fl1-course-in-full");

    // Another course's "In full" replaces the first; "Less" closes it.
    if ((await opens.count()) > 1) {
      await opens.nth(1).click();
      await gm.waitForFunction((f) => {
        const d = document.querySelector(".insys [data-course-detail]");
        return !!d && d.getAttribute("data-course-detail") !== "" && document.querySelector(`.insys [data-course-open='${f}']`)?.getAttribute("aria-expanded") === "false";
      }, first, { timeout: 10000 });
      assert.equal(await detail.count(), 1, "still one course in full");
      await opens.nth(1).click();
    } else await opens.first().click();
    await detail.waitFor({ state: "detached", timeout: 10000 });

    // Night chart, with a course open.
    await opens.first().click();
    await detail.waitFor();
    await more(gm, "Night chart");
    await gm.waitForTimeout(300);
    await shot(gm, "fl1-course-in-full-night");
    await more(gm, "Night chart");

    // Phone: a course in full fits the width.
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
    phone.on("pageerror", (e) => errors.push(`phone: ${e.message}`));
    const pfc = await computer(phone);
    await pfc.locator("[data-course][data-offered='true'] [data-course-open]").first().click();
    await pfc.locator("[data-course-detail]").waitFor({ timeout: 10000 });
    const over = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 1, `no sideways scroll on a phone (${over}px over)`);
    await shot(phone, "fl1-course-in-full-phone", true);

    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`${name}: a course in full on Voyages: drawn large with its burns and orbits, burns dated from now, light delay, why; one at a time; night chart; phone`);
  }
} finally {
  server.kill();
}
