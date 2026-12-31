// The Base yard (BM1) in a real browser, against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/base-yard.e2e.mjs [--screens <dir>]. The Shipyard's other bench: a first base is there to change; "People
// and purpose" lays another out; a block and a pad go in by hand and its power is sized again; it is asked to run on
// fusion; it is kept, a new one started, the kept one opened again whole, and put on a world. Phone width fits.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, more } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 1200 });

try {
  const browser = await chromium.launch();
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(gm);
  await startAt(gm, server.base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await go(gm, "system");
  await more(gm, "Start sheet");
  await gm.locator('[data-door="sol"]').click();
  await gm.locator('.area-chart .body[aria-label^="Mars"]').first().waitFor({ timeout: 30000 });
  await gm.locator('.area-chart .body[aria-label^="Mars"]').first().locator(".hit").click({ timeout: 30000 });
  await desk(gm, "Edit");
  await go(gm, "ship-builder");
  await gm.locator('[data-bench="bases"]').click({ timeout: 60000 });

  const yard = gm.locator("[data-base-yard]");
  /** Waits until the yard's figure is what is wanted: a value, or more than a number. */
  const is = (what, want) => gm.waitForFunction(([k, w]) => {
    const v = document.querySelector("[data-base-yard]")?.getAttribute(k) ?? "";
    return typeof w === "object" ? Number(v) > w.over : v === String(w);
  }, [`data-${what}`, want], { timeout: 60000 });
  const now = async (what) => (await yard.getAttribute(`data-${what}`)) ?? "";
  await is("rooms", { over: 4 });
  await gm.waitForFunction(() => document.querySelector("[data-base-yard]")?.getAttribute("data-source"), undefined, { timeout: 60000 });
  assert.match(await yard.locator("[data-yard-world] option:checked").innerText(), /Mars/);
  await shot(gm, "1-first");

  // The wizard: thirty scavengers.
  await yard.locator("[data-yard-wizard]").click();
  await yard.locator("[data-yard-people]").fill("30");
  await yard.locator("[data-yard-purpose]").selectOption("hideout");
  await yard.locator("[data-yard-make]").click();
  await yard.locator("[data-yard-drop='hulk']").waitFor({ timeout: 60000 });
  await shot(gm, "2-hideout");

  // By hand: a block, a pad, and the power for them.
  const watts = () => yard.locator("[data-yard-watts]").innerText();
  const [rooms, pieces, before] = [Number(await now("rooms")), Number(await now("pieces")), await watts()];
  await yard.locator('[data-block="room-greenhouse"]').click();
  const plan = yard.locator("[data-floor-svg]");
  const b = await plan.boundingBox();
  await plan.click({ position: { x: b.width * 0.12, y: b.height * 0.12 } });
  await is("rooms", rooms + 1);
  await yard.locator('[data-yard-add="landing-pad"]').click();
  await is("pieces", pieces + 1);
  await gm.waitForFunction((w) => document.querySelector("[data-yard-watts]")?.textContent !== w, before, { timeout: 30000 });
  await yard.locator("[data-yard-power]").selectOption("solar+fusion");
  await is("source", "both");
  assert.match(await yard.locator("[data-yard-why]").innerText(), /sunlight.*fusion/is);
  await yard.locator("[data-yard-look]").selectOption("crystal");
  await shot(gm, "3-by-hand");
  await yard.locator("[data-yard-undo]").click();
  await gm.waitForFunction(() => document.querySelector("[data-yard-look]")?.value !== "crystal", undefined, { timeout: 15000 });

  // Kept, another begun from one block, then opened again as it was.
  await yard.locator("[data-yard-name]").fill("Rust Hollow");
  await yard.locator("[data-yard-keep]").click();
  await yard.locator("[data-yard-note]", { hasText: "Rust Hollow is kept" }).waitFor({ timeout: 30000 });
  const [keptRooms, keptPieces] = [Number(await now("rooms")), Number(await now("pieces"))];
  await yard.locator("[data-yard-blank]").click();
  await is("rooms", 1);
  await yard.locator("[data-yard-open]").selectOption({ label: "Rust Hollow (yours)" });
  await is("rooms", keptRooms);
  await is("pieces", keptPieces);
  assert.equal(await yard.locator("[data-yard-power]").inputValue(), "solar+fusion");

  // Ships stay ships: the kept base is not among them.
  await gm.locator('[data-bench="ships"]').click();
  await gm.locator("[data-builder-screen] [data-builder]").waitFor({ timeout: 60000 });
  await gm.locator("[data-example-ships]").click();
  assert.equal(await gm.locator("[data-builder]", { hasText: "Rust Hollow" }).count(), 0);
  await gm.locator('[data-bench="bases"]').click();
  await yard.locator("[data-yard-open]").selectOption({ label: "Rust Hollow (yours)" }, { timeout: 60000 });
  await is("rooms", keptRooms);
  await yard.locator("[data-yard-put]").click();
  await yard.locator("[data-yard-note]", { hasText: /Rust Hollow stands/ }).waitFor({ timeout: 90000 }).catch(async () => assert.fail(await yard.innerText()));
  await shot(gm, "4-put");
  await go(gm, "system");
  // Its pieces, and the few vehicles thirty people keep (GV5).
  await gm.waitForFunction((n) => ((ships) => ships > n && ships <= n + 12)(Number(document.querySelector(".area-chart [data-ships]")?.getAttribute("data-ships"))), keptPieces, { timeout: 30000 });

  assert.deepEqual(errors, [], `page errors: ${errors.join("; ")}`);
  await gm.setViewportSize({ width: 390, height: 844 });
  await go(gm, "ship-builder").catch(() => {});
  await gm.locator('[data-bench="bases"]').click({ timeout: 30000 });
  await is("rooms", { over: 4 });
  const wide = await yard.evaluate((e) => e.scrollWidth - e.clientWidth);
  assert.ok(wide <= 1, `${wide} px too wide on a phone`);
  // The screen measured itself by an area that grows with it, so on a phone it grew for ever (26 Dec 2026).
  const tall = () => gm.locator("[data-builder-screen]").evaluate((e) => e.getBoundingClientRect().height);
  await gm.locator('[data-bench="ships"]').click();
  await gm.waitForTimeout(1500);
  assert.ok((await tall()) <= 844, `the Shipyard is ${await tall()} px tall in a window of 844`);
  await gm.locator('[data-bench="bases"]').click();
  await gm.waitForTimeout(500);
  await shot(gm, "5-phone");
  await browser.close();
  console.log("base-yard.e2e: ok");
} finally {
  server.kill();
}
