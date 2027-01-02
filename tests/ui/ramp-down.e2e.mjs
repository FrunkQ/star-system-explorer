// A drop ship that stands on the ground lets its stern down and its ramp with it (Alex, 2 Jan 2027: "the lower legs could
// lower to lower its rear so the door is the ramp"), in a real browser against the built shell, on the Moon, with a
// player's screen watching. Usage: node tests/ui/ramp-down.e2e.mjs [--screens <dir>]
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, more, pinClock } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 1500 });
const S = "[data-surface]";
const at = (p, k) => p.locator(S).getAttribute(k);
const say = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);

const pages = [];
try {
  const browser = pinClock(await chromium.launch());
  const context = await browser.newContext();
  const errors = [];
  const gm = await context.newPage();
  await gm.setViewportSize({ width: 1280, height: 800 });
  gm.setDefaultTimeout(90000);
  pages.push(gm);
  collectErrors(gm, errors, "gm");
  await startAt(gm, server.base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await desk(gm, "Play");
  const popup = context.waitForEvent("page", { timeout: 3000 }).catch(() => null);
  await gm.getByRole("button", { name: "Share with players" }).click();
  (await popup)?.close();
  const link = await gm.getAttribute("[data-players-link]", "data-players-link");
  const pl = await context.newPage();
  await pl.setViewportSize({ width: 960, height: 640 });
  pl.setDefaultTimeout(90000);
  pages.push(pl);
  collectErrors(pl, errors, "player");
  await pl.goto(link);
  await pl.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])");
  await more(gm, "Start sheet");
  await gm.locator('[data-door="sol"]').click();
  await gm.locator('.area-chart .body[aria-label^="Earth"]').first().locator(".hit").click({ timeout: 60000 });
  await go(gm, "surface");
  await gm.waitForSelector(`${S} [data-site-map]`);
  const hash = await gm.evaluate(() => location.hash);
  await gm.evaluate((h) => (location.hash = h), `${hash.split("?")[0].replace(/body(:|%3A)earth/i, (_, c) => (c === ":" ? "body:earth/body:moon" : encodeURIComponent("body:earth/body:moon")))}?site=1.28,22.44`);
  await gm.waitForFunction(() => /Moon/.test(document.querySelector("[data-surface]")?.textContent ?? ""));
  await gm.waitForSelector(`${S}:not([data-verdict=''])`);

  // The lifter has nothing more to do once she stands; the armoured one has its ramp.
  await gm.locator("[data-lander]").selectOption("design:kittiwake");
  await gm.waitForSelector(`${S}:not([data-verdict=''])`);
  await gm.locator("[data-send-view]").click();
  await pl.waitForSelector(`${S}[data-watching]:not([data-verdict=''])`);
  assert.equal(await gm.locator("[data-next-thing]").count(), 0, "not before it stands");
  await gm.locator("[data-land]").click();
  await gm.waitForSelector(`${S}[data-phase='flying']`);
  await gm.locator("[data-skip]").click();
  for (const p of [gm, pl]) await p.waitForSelector(`${S}[data-phase='down']`);
  const ramp = gm.locator("[data-next-thing]");
  await ramp.waitFor();
  assert.equal((await ramp.textContent()).trim(), "Ramp down");
  assert.equal(await pl.locator("[data-next-thing]").count(), 0, "the game master's alone");
  await shot(gm, "ramp-shut");
  for (const p of [gm, pl]) assert.equal(await at(p, "data-next"), null);
  await ramp.click();
  for (const p of [gm, pl]) await p.waitForSelector(`${S}[data-next='done']`);
  await shot(gm, "ramp-down");
  await shot(pl, "ramp-down-player");
  await ramp.click();
  for (const p of [gm, pl]) await p.waitForSelector(`${S}:not([data-next])`);
  say("let down, and drawn up again");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("ramp-down e2e: ok");
} catch (e) {
  for (const [i, p] of pages.entries()) await shot(p, `drop-failed-${i}`).catch(() => {});
  throw e;
} finally {
  server.kill();
}
