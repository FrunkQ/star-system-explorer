// Guided walks (GW1, top-level design 3.2 and 10), in a real browser against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/guide.e2e.mjs [--screens <dir>]
// ?walk=zoom-out opens the Solar System with no start sheet and plays the walk: the caption sits beside the control it
// is about, joined to it by an inked arrow; the pointer shows the press once, then "Your turn"; each step moves on by
// itself when the person has done the real thing; Back, Next and Leave are there; nothing is blocked. Finishing marks
// the walk walked on this device. Under reduced motion the pointer is a still frame. On a phone the caption is a sheet
// at the foot and nothing runs off the side.
import "./chart-first.mjs";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { pinClock } from "./nav.mjs";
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
  await page.waitForTimeout(500);
  if (screens) (mkdirSync(screens, { recursive: true }), await page.screenshot({ path: `${screens}/${n}.png` }));
};
const stepIs = (page, id) => page.waitForSelector(`[data-walk-step="${id}"]`, { timeout: 60000 });

try {
  for (const [vp, viewport, motion] of [["desk", { width: 1440, height: 900 }, "no-preference"], ["phone", { width: 390, height: 844 }, "reduce"]]) {
    const browser = pinClock(await chromium.launch());
    const context = await browser.newContext({ viewport, reducedMotion: motion });
    const gm = await context.newPage();
    const errors = [];
    gm.on("pageerror", (e) => errors.push(e.message));
    await gm.goto(`${base}?walk=zoom-out`);
    await gm.waitForSelector('[data-walk="zoom-out"]', { timeout: 30000 });
    assert.equal(await gm.locator("[data-start]").count(), 0, "a walk asked for by address opens with no start sheet");
    await gm.waitForSelector('.place[data-scale="system"]');
    await gm.waitForFunction(() => /Solar System/.test(document.querySelector(".place")?.textContent ?? ""), null, { timeout: 60000 });
    await stepIs(gm, "out-local");
    const cap = gm.locator("[data-walk-caption]");
    assert.match(await cap.textContent(), /1 of 5/);
    assert.match(await cap.textContent(), /the level above, the Local galaxy/);
    // The layer blocks nothing: the page under it still takes the press.
    assert.equal(await gm.locator(".guide-walk").evaluate((e) => getComputedStyle(e).pointerEvents), "none");
    if (motion === "reduce") {
      await gm.waitForSelector("[data-walk-turn]");
      assert.ok((await gm.locator(".guide-walk circle.still").count()) >= 1, "reduced motion: the gesture as a still frame");
    } else {
      // The pointer shows the press, then it is the person's turn.
      await gm.waitForSelector('[data-walk-phase="turn"]:not([data-walk-shown="0"])', { timeout: 8000 });
      assert.match(await cap.textContent(), /Your turn: press it to go out to the Local galaxy/);
      assert.equal(await gm.locator(".guide-walk path.arrow").count(), 1, "an inked arrow joins the caption to the control");
    }
    // The caption sits beside the control and stays on the screen.
    const c = await cap.boundingBox();
    assert.ok(c.x >= 0 && c.x + c.width <= viewport.width + 1 && c.y >= 0 && c.y + c.height <= viewport.height + 1, "the caption is on the screen");
    if (vp === "phone") {
      assert.ok(c.y + c.height > viewport.height - 20, "on a phone the caption is a sheet at the foot");
      const over = await gm.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(over <= 0, `phone overflows by ${over} px`);
    }
    await shot(gm, `walk-1-${vp}`);

    // Doing the real thing moves the walk on: out to the Local galaxy, then the whole galaxy.
    await gm.locator(".place .step.up").first().click();
    await stepIs(gm, "out-galaxy");
    await gm.locator(".place .step.up").first().click();
    await stepIs(gm, "out-nearby");
    assert.match(await gm.locator(".place").getAttribute("data-scale"), /galaxy/);
    await shot(gm, `walk-2-${vp}`);
    // Back goes to the step before, which says it is done already; Next comes back.
    await gm.locator("[data-walk-caption] button", { hasText: "Back" }).click();
    await stepIs(gm, "out-galaxy");
    await gm.waitForSelector("[data-walk-done]");
    assert.match(await gm.locator("[data-walk-done]").textContent(), /Done already/);
    await gm.locator("[data-walk-next]").click();
    await stepIs(gm, "out-nearby");
    await gm.locator(".place .step.up").first().click();
    await stepIs(gm, "out-web");
    await gm.locator(".place .step.up").first().click();
    await stepIs(gm, "back-system");
    await shot(gm, `walk-4-${vp}`);
    await gm.locator('.rail [data-go="back"]:visible').first().click();
    await stepIs(gm, "end");
    assert.match(await gm.locator("[data-walk-end]").textContent(), /Page Up and Page Down/);
    await shot(gm, `walk-end-${vp}`);
    await gm.locator("[data-walk-finish]").click();
    await gm.waitForSelector(".guide-walk", { state: "detached" });
    assert.deepEqual(JSON.parse(await gm.evaluate(() => localStorage.getItem("sse4.guide.walked") ?? "[]")), ["zoom-out"], "finishing marks the walk walked here");

    // Leave ends a walk at any step; an unknown walk says so.
    await gm.goto(`${base}?walk=zoom-out`);
    await stepIs(gm, "out-local");
    await gm.locator("[data-walk-leave]").click();
    await gm.waitForSelector(".guide-walk", { state: "detached" });
    await gm.goto(`${base}?walk=no-such-walk`);
    await gm.waitForFunction(() => /no walk called "no-such-walk"/.test(document.body.textContent ?? ""), null, { timeout: 30000 });
    assert.deepEqual(errors, [], `no page errors (${vp})`);
    await browser.close();
  }
  console.log("guide: walks play on the real app, desktop and phone");
} finally {
  server.kill();
}
