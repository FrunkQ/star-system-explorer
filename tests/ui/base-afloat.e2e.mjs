// Bases afloat (BM4) in a real browser, against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/base-afloat.e2e.mjs [--screens <dir>]. At Saturn the game master lays out a gas station held up in its
// air, takes it deeper, gives it another look, puts it there, and finds it from inside the air.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 1500 });

try {
  const browser = await chromium.launch();
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(gm);
  await startAt(gm, server.base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await go(gm, "system");
  await more(gm, "Start sheet");
  await gm.locator('[data-door="sol"]').click();
  const saturn = gm.locator('.area-chart .body[aria-label^="Saturn"]').first();
  await saturn.waitFor({ timeout: 30000 });
  await saturn.locator(".hit").click({ timeout: 30000 });
  const address = `${decodeURIComponent(gm.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0]}/body:saturn`;
  const drive = (c, a) => gm.evaluate(([x, y]) => globalThis.sse.drive(x, y), [c, a]);
  assert.equal((await drive("add_construct", { at: address })).status, "done");
  await gm.locator("[data-construct-make]").click();
  const maker = gm.locator("[data-base-maker]");
  const picture = maker.locator("[data-base-picture]");

  // Saturn has no ground: what is laid out there floats unless it is asked into orbit.
  await maker.locator('[data-base-afloat][aria-pressed="true"]').waitFor({ timeout: 60000 });
  assert.equal(await maker.locator("[data-base-ground]").count(), 0, "no ground to stand on is offered");
  await maker.locator("[data-base-purpose]").selectOption("gas");
  const level = maker.locator("[data-afloat-level]");
  await level.waitFor({ timeout: 60000 });
  await picture.waitFor({ timeout: 60000 });
  const bar = async () => Number(await level.getAttribute("data-afloat-level"));
  assert.match(await maker.locator("[data-base-why]").innerText(), /envelope|held up/i);
  await shot(gm, "1-where-it-suits");
  await maker.locator("[data-base-close]").click();
  const suits = await bar();
  await maker.locator("[data-afloat-depth]").evaluate((e) => ((e.value = String(Number(e.value) - 150)), e.dispatchEvent(new Event("input", { bubbles: true }))));
  await gm.waitForFunction((b) => Number(document.querySelector("[data-afloat-level]")?.getAttribute("data-afloat-level")) < 0.9 * b, suits, { timeout: 30000 });
  await maker.locator("[data-base-style]").selectOption("grown");
  await gm.waitForTimeout(500);
  await shot(gm, "2-higher-and-grown");
  const at = await bar();
  await maker.locator("[data-base-name]").fill("Ring Reach");
  await maker.locator("[data-base-put]").click();
  await maker.waitFor({ state: "hidden", timeout: 60000 }).catch(async () => assert.fail(await maker.innerText()));

  // From inside the air it is marked at its level, and a press goes beside it.
  await drive("select", { address });
  await go(gm, "surface");
  await gm.locator("[data-godown]").waitFor({ timeout: 90000 });
  const there = gm.locator("[data-godown-afloat]");
  await there.waitFor({ timeout: 60000 });
  assert.match(await there.innerText(), /Ring Reach/);
  await there.getByRole("button", { name: "Ring Reach" }).click();
  await gm.waitForFunction(() => !document.querySelector("[data-godown]")?.hasAttribute("data-flying"), undefined, { timeout: 60000 });
  await gm.waitForFunction(() => Number(document.querySelector("[data-godown-canvas]")?.getAttribute("data-afloat-pixels")) > 8000, undefined, { timeout: 60000 });
  const eye = Number(await gm.locator("[data-godown]").getAttribute("data-station"));
  assert.ok(Math.abs(Math.log(eye / at)) < 0.05, `the eye is at ${eye} bar, it floats at ${at}`);
  await shot(gm, "3-beside-it");

  // Venus has ground, and what floats over it is seen from its air all the same: its card goes down to it there (UR8).
  await go(gm, "system");
  const venus = address.replace(/saturn$/, "venus");
  await drive("select", { address: venus });
  assert.equal((await drive("add_construct", { at: venus })).status, "done");
  await gm.locator("[data-construct-make]").click();
  // Red once online (31 Dec 2026) with the maker or its Afloat missing, cause unknown: it says what stood there instead.
  await maker.locator("[data-base-afloat]").click({ timeout: 60000 }).catch(async (e) => assert.fail(`no Afloat at Venus: ${await gm.evaluate(() => JSON.stringify({ open: /** @type {HTMLDialogElement | null} */ (document.querySelector("[data-construct-dialog]"))?.open, says: /** @type {HTMLElement | null} */ (document.querySelector("[data-add-construct]"))?.innerText.slice(0, 600), where: /** @type {any} */ (globalThis).sse.where?.() }))} (${e.message.split("\n")[0]})`));
  await level.waitFor({ timeout: 60000 });
  await maker.locator("[data-base-name]").fill("High Garden");
  await maker.locator("[data-base-put]").click();
  await maker.waitFor({ state: "hidden", timeout: 60000 }).catch(async () => assert.fail(await maker.innerText()));
  await gm.locator("[data-go-beside]").click({ timeout: 60000 });
  await gm.waitForFunction(() => Number(document.querySelector("[data-godown-canvas]")?.getAttribute("data-afloat-pixels")) > 8000, undefined, { timeout: 90000 });
  assert.match(await gm.locator("[data-godown-depth]").innerText(), /above the ground/);
  assert.ok(Number(await gm.locator("[data-godown-canvas]").getAttribute("data-afloat-lamps")) >= 2, "its running lights are in sight");
  await shot(gm, "4-venus");
  await gm.locator("[data-godown-ground]").click();
  await gm.locator("[data-godown]").waitFor({ state: "detached", timeout: 60000 });

  assert.deepEqual(errors, [], `page errors: ${errors.join("; ")}`);
  await browser.close();
  console.log("base-afloat.e2e: ok");
} finally {
  server.kill();
}
