// Travelogues (TL1, TL4, GZ3), against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/travelogue.e2e.mjs [--screens <dir>]
// A postcard of Earth on the Globe is given a way of arriving on its back ("Arrive by": Zoom in from the system, with
// its dials), becomes a travelogue on the wall, and Go there plays the journey: the system level on the chart room's
// own System 3D in True at Real scale, aimed at the card's world, then a dip through the page's ground onto the card's
// own screen, ending on the card. A cut (Arrive by: Cut) takes the travel part off again.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens);
const EARTH = "u:kestrel/sys:sol/body:2";

try {
  const browser = await chromium.launch();
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  collectErrors(page, errors);
  await startAt(page, server.base, "sol");
  // The door is through once the chart shows the Solar System (it turns to the chart when it finishes).
  await page.locator('.area-chart .body[aria-label^="Earth,"]').first().waitFor({ timeout: 60000 });
  assert.equal((await page.evaluate((m) => window.sse.drive("world", { address: m }), EARTH)).status, "done");
  assert.equal((await page.evaluate(() => window.sse.drive("screen", { screen: "body" }))).status, "done");
  await page.waitForFunction(() => decodeURIComponent(location.hash).startsWith("#chart/world/"), null, { timeout: 30000 });
  // The Globe keeps its camera once it has drawn: a postcard taken then reopens it exactly.
  await page.locator("[data-motion]").first().waitFor({ timeout: 60000 });
  let took = null;
  for (let i = 0; i < 40 && took?.status !== "done"; i++) {
    took = await page.evaluate(() => window.sse.drive("take_postcard", {}));
    if (took.status !== "done") await page.waitForTimeout(500);
  }
  assert.equal(took.status, "done", JSON.stringify(took));

  // The card's back: Arrive by, a cut until chosen, with every level above the card's own to zoom in from.
  await page.waitForSelector("[data-postcard-back]", { state: "attached", timeout: 30000 });
  await page.locator("[data-postcard-turn]").first().click();
  const arrive = page.locator("[data-postcard-arrive-by]");
  assert.equal(await arrive.inputValue(), "cut");
  const opts = await arrive.locator("option").allInnerTexts();
  assert.ok(opts.includes("Cut: it simply opens") && opts.includes("Zoom in from the system") && opts.includes("Zoom in from the cosmic web"), opts.join(" | "));
  assert.ok(!opts.some((o) => /from the world/.test(o)), "never from the card's own level");
  await arrive.selectOption("zoom:system");
  await page.waitForFunction(() => /Zoom in from the system: 2 levels, stopping at each, stately/.test(document.querySelector("[data-postcard-arrive-line]")?.textContent ?? ""));
  // One smooth zoom turns the HUD and words off with it.
  await page.locator("[data-postcard-dial=stops]").selectOption("none");
  assert.ok(await page.locator("[data-postcard-dial=hud]").isDisabled(), "the HUD dial rests with one smooth zoom");
  await page.locator("[data-postcard-dial=stops]").selectOption("each");
  await shot(page, "1-arrive-by");
  // Kept on the card in the campaign, as a travelogue.
  assert.ok(await page.locator("[data-postcard-travelogue]").count(), "the card says it is a travelogue");

  // Go there plays it: the system on System 3D, a dip, the card's own screen, and the end on the card.
  await page.locator(".foot .ctl", { hasText: "Go there" }).click();
  const player = page.locator("[data-journey-player]");
  await player.waitFor({ timeout: 30000 });
  await page.waitForFunction(() => document.querySelector("[data-journey-go]")?.textContent === "Zoom in", null, { timeout: 60000 });
  assert.equal(await player.getAttribute("data-journey-room"), "system");
  assert.match(decodeURIComponent(await page.evaluate(() => location.hash)), /^#chart\/system\/u:kestrel\/sys:sol/, "the system level is the chart room's own system screen");
  await shot(page, "2-system-level");
  await page.keyboard.press("Space");
  const rooms = new Set();
  for (let i = 0; i < 120; i++) {
    const s = await player.evaluate((p) => ({ room: p.getAttribute("data-journey-room"), done: p.hasAttribute("data-journey-done"), go: document.querySelector("[data-journey-go]")?.textContent })).catch(() => null);
    if (!s) break;
    if (s.room) rooms.add(s.room);
    if (s.done) break;
    if (s.go === "Go on") await page.keyboard.press("Space");
    await page.waitForTimeout(250);
  }
  assert.deepEqual([...rooms], ["system", "card"], "the system, then the card's own screen");
  await page.waitForFunction(() => decodeURIComponent(location.hash).startsWith("#chart/world/"), null, { timeout: 30000 });
  await shot(page, "3-ended-on-card");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("travelogue e2e: ok");
} finally {
  server.kill();
}
