// Known to, live on the kernel (SV2 part 3, secrets and visibility design 4 and 5), against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/known.e2e.mjs [--screens <dir>].
// The GM shares Kestrel from the Play desk and a player joins. On Tarn's card the eye shows; one press reveals Tarn to
// the table (held two seconds while players are connected), the player's screen fills in, and Undo takes it back.
// The popup opens from the caret and Escape closes it; the eye is reachable and pressable by keyboard alone.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);

try {
  const browser = await chromium.launch();
  const context = await browser.newContext({ deviceScaleFactor: screens ? 2 : 1 });
  const errors = [];
  const gm = await context.newPage();
  await gm.setViewportSize({ width: 1440, height: 900 });
  collectErrors(gm, errors, "gm");
  await startAt(gm, base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])");
  await desk(gm, "Play");
  const popup = context.waitForEvent("page", { timeout: 3000 }).catch(() => null);
  await gm.getByRole("button", { name: "Share with players" }).click();
  (await popup)?.close();
  const pl = await context.newPage();
  await pl.setViewportSize({ width: 1280, height: 860 });
  collectErrors(pl, errors, "player");
  await pl.goto(await gm.getAttribute("[data-players-link]", "data-players-link"));
  await pl.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });

  // The chart follows the table's knowledge on the Play desk's own lens (pencil and ink, SV3): Ember, unknown to the
  // table, is in pencil (mark and name); Tarn, heard of, is not.
  const body = (n) => gm.locator(`.area-chart .body[aria-label^="${n},"]`).first();
  await body("Ember").locator("[data-pencil]").waitFor({ timeout: 20000 });
  assert.equal(await body("Ember").getAttribute("data-known"), "no");
  assert.equal(await body("Tarn").locator("[data-pencil]").count(), 0, "a body the table has heard of is not pencilled");
  const tarnBefore = await body("Tarn").getAttribute("data-known");

  // Tarn's card shows its eye, at the title.
  await body("Tarn").locator(".hit").click();
  const mark = gm.locator("span.known[data-known]:not([data-known-field])").first();
  const eye = mark.locator("[data-known-eye]");
  await eye.waitFor({ timeout: 20000 });
  assert.equal(await mark.getAttribute("data-known"), "heard_of", "the table has heard of Tarn, no more");
  const lines = gm.locator("span.known[data-known-field]");
  assert.ok((await lines.count()) >= 3, "each card line has its eye");
  const plMass = () => pl.locator("[data-field='body.mass'] dd").first().innerText();
  assert.match(await plMass(), /not yet scanned/);
  await shot(gm, "known-eye-heard-of");

  // One press reveals: the eye opens at once, the send waits out the two-second hold, the player's card fills in.
  await eye.click();
  assert.equal(await mark.getAttribute("data-known"), "known");
  await gm.locator("[data-known-slip]").waitFor();
  assert.match(await gm.locator("[data-known-slip]").innerText(), /Undo/);
  // The chart follows the press: Tarn's mark reads again from the table's knowledge.
  await gm.waitForFunction((was) => document.querySelector('.area-chart .body[aria-label^="Tarn,"]')?.getAttribute("data-known") !== was, tarnBefore, { timeout: 10000 });
  await gm.waitForTimeout(400);
  await shot(gm, "known-revealed-slip");
  await pl.waitForFunction(() => !/not yet scanned/.test(document.querySelector("[data-field='body.mass'] dd")?.textContent ?? "not yet scanned"), null, { timeout: 15000 });
  const massNow = await plMass();
  console.log("player's Tarn mass after the reveal:", massNow);
  await shot(pl, "known-player-after-reveal");

  // Undo puts back exactly what the press did.
  await gm.locator("[data-known-undo]").click();
  await pl.waitForFunction(() => /not yet scanned/.test(document.querySelector("[data-field='body.mass'] dd")?.textContent ?? ""), null, { timeout: 15000 });
  await gm.waitForFunction(() => document.querySelector("span.known[data-known]:not([data-known-field])")?.getAttribute("data-known") === "heard_of", null, { timeout: 10000 });

  // The popup opens from the caret, by keyboard, and Escape closes it.
  const caret = mark.locator("[data-known-open]");
  await caret.focus();
  await gm.keyboard.press("Enter");
  const pop = gm.locator("[data-known-pop]");
  await pop.waitFor();
  assert.ok((await pop.locator("[data-known-audience]").count()) >= 1, "a row per audience");
  await gm.waitForTimeout(600);
  await shot(gm, "known-popup");
  await gm.keyboard.press("Escape");
  await pop.waitFor({ state: "detached", timeout: 5000 });

  // The clock stepped on a few days (on Run the clock has the ruler's place, three desks design 7.3): the eye reads and
  // changes at the campaign's now, so it stays where it was pressed.
  for (let i = 0; i < 3; i++) await gm.locator('[data-clock-step="day"]').click();
  // Keyboard only: focus the eye and press Space.
  await eye.focus();
  await gm.keyboard.press(" ");
  assert.equal(await mark.getAttribute("data-known"), "known");
  await pl.waitForFunction(() => !/not yet scanned/.test(document.querySelector("[data-field='body.mass'] dd")?.textContent ?? "not yet scanned"), null, { timeout: 15000 });
  await gm.waitForTimeout(1000);
  assert.equal(await mark.getAttribute("data-known"), "known", "the eye stays open after the kernel is read again");

  // The body globe in pencil (SV3, the shared draw style): Ember, still unknown to the table, opens in a dotted ring
  // with words saying so on the Play desk; on Explore the same globe is plain ink.
  await body("Ember").click();
  await go(gm, "body");
  await gm.locator("[data-body] .globe[data-pen=pencil]").waitFor({ timeout: 20000 });
  assert.match(await gm.locator("[data-pen-note]").innerText(), /not known to the table/);
  await shot(gm, "known-body-pencil");
  await desk(gm, "Explore");
  await gm.locator("[data-body] .globe[data-pen=ink]").waitFor();
  assert.equal(await gm.locator("[data-pen-note]").count(), 0);

  // A star hidden with what is inside it takes its worlds with it (Mr. Wagyu, 30 Dec 2026: they stayed on the table's
  // screens), and how far it reaches may be picked after what it is set to.
  await desk(gm, "Play");
  await go(gm, "system");
  const theirs = (n) => pl.evaluate((w) => document.documentElement.outerHTML.includes(w), n);
  assert.ok(await theirs("Tarn"), "the table knows of Tarn");
  const star = await gm.evaluate(() => globalThis.sse.where().record.scope);
  await gm.locator('.area-chart .body[aria-label*="star" i] .hit').first().click();
  await caret.click();
  await pop.locator('[data-known-audience="everyone"] [data-known-step="gm_only"]').click();
  await pop.locator('[data-known-scope="children"]').click();
  await pl.waitForFunction(() => !document.documentElement.outerHTML.includes("Tarn"), null, { timeout: 20000 }).catch(() => assert.fail(`the table still has Tarn after ${star}'s star was hidden with what is inside it`));
  await gm.keyboard.press("Escape");
  await body("Tarn").locator("[data-pencil]").waitFor({ timeout: 20000 });
  await shot(gm, "known-star-and-inside-hidden");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("known e2e: ok");
} finally {
  server.kill();
}
