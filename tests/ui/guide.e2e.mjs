// Guided walks (GW1, top-level design 3.2 and 10), in a real browser against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/guide.e2e.mjs [--screens <dir>]
// ?walk=zoom-out opens the Solar System with no start sheet and plays the walk: the caption sits beside the control it
// is about, joined to it by an inked arrow; the pointer shows the press once, then "Your turn"; each step moves on by
// itself when the person has done the real thing; Back, Next and Leave are there; nothing is blocked. Finishing marks
// the walk walked on this device. Under reduced motion the pointer is a still frame. On a phone the caption is a sheet
// at the foot and nothing runs off the side.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { pinClock } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, shooter } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens, { settle: 500 });
const stepIs = (page, id) => page.waitForSelector(`[data-walk-step="${id}"]`, { timeout: 60000 });

try {
  for (const [vp, viewport, motion] of [["desk", { width: 1440, height: 900 }, "no-preference"], ["phone", { width: 390, height: 844 }, "reduce"]]) {
    const browser = pinClock(await chromium.launch());
    const context = await browser.newContext({ viewport, reducedMotion: motion });
    const gm = await context.newPage();
    const errors = collectErrors(gm);
    await gm.goto(`${base}?walk=zoom-out`);
    await gm.waitForSelector('[data-walk="zoom-out"]', { timeout: 30000 });
    assert.equal(await gm.locator("[data-start]").count(), 0, "a walk asked for by address opens with no start sheet");
    await gm.waitForSelector('.place[data-scale="system"]');
    await gm.waitForFunction(() => /Solar System/.test(document.querySelector(".place")?.textContent ?? ""), null, { timeout: 60000 });
    await stepIs(gm, "out-local");
    const cap = gm.locator("[data-walk-caption]");
    assert.match(await cap.textContent(), /1 of 5/);
    assert.match(await cap.textContent(), /The level before it is Local stars/);
    // The layer blocks nothing: the page under it still takes the press.
    assert.equal(await gm.locator(".guide-walk").evaluate((e) => getComputedStyle(e).pointerEvents), "none");
    if (motion === "reduce") {
      await gm.waitForSelector("[data-walk-turn]");
      assert.ok((await gm.locator(".guide-walk circle.still").count()) >= 1, "reduced motion: the gesture as a still frame");
    } else {
      // The pointer shows the press, then it is the person's turn.
      await gm.waitForSelector('[data-walk-phase="turn"]:not([data-walk-shown="0"])', { timeout: 8000 });
      assert.match(await cap.textContent(), /Your turn: press Local stars/);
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
    if (vp === "desk") {
      // Sliding to its control the caption can cross it, and must let the press through (29 Dec 2026); its buttons still answer.
      const taken = await cap.evaluate((e) => new Promise((ok) => {
        const takes = (x) => getComputedStyle(x).pointerEvents;
        const seen = [];
        e.addEventListener("transitionrun", (ev) => ev.target === e && !seen.length && requestAnimationFrame(() => seen.push(takes(e), takes(e.querySelector("button")))));
        e.addEventListener("transitionend", (ev) => ev.target === e && seen.length && setTimeout(() => ok([...seen.slice(0, 2), takes(e)]), 300));
        document.querySelector("[data-walk-target]").style.translate = "0 90px";
        setTimeout(() => ok(["it never slid"]), 5000);
      }));
      assert.deepEqual(taken, ["none", "auto", "auto"], "a sliding caption takes no press but its buttons'");
      await gm.evaluate(() => (document.querySelector("[data-walk-target]").style.translate = ""));
    }

    // Doing the real thing moves the walk on: out to the Local galaxy, then the whole galaxy.
    await gm.locator('nav.place [data-level-go="local"]').click();
    await stepIs(gm, "out-galaxy");
    await gm.locator('nav.place [data-level-go="galaxy"]').click();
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
    await gm.locator('nav.place [data-level-go="nearby"]').click();
    await stepIs(gm, "out-web");
    await gm.locator('nav.place [data-level-go="filament"]').click();
    await stepIs(gm, "back-system");
    // The walk waits for the web to be drawn before it speaks of the way back (V9w8).
    assert.equal(await gm.locator(".foam[data-web-drawn]").count(), 1, "the strands are on the screen");
    await shot(gm, `walk-4-${vp}`);
    await gm.locator('nav.place [data-level-go="system"]').click();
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
