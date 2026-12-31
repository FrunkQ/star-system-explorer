// The ship's display left up for a whole flight (RG2), against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/ship-display.e2e.mjs [--screens <dir>]
// A second screen at the table is opened on the ship's display and never touched again. It waits with no ship, shows the
// orbit once the party has one, goes over to the voyage when the game master flies it to Mars, and stays put when the
// game master sends the table another view. (The way up and the landing on it: takeoff.e2e and landing-table.e2e.)
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, more, view, way } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 800 });
const t0 = Date.now();
const step = (s) => console.log(`ship display e2e: ${((Date.now() - t0) / 1000).toFixed(0)} s: ${s}`);

try {
  const browser = await chromium.launch();
  const context = await browser.newContext({ deviceScaleFactor: screens ? 2 : 1 });
  const errors = [];
  const gm = await context.newPage();
  await gm.setViewportSize({ width: 1440, height: 900 });
  gm.setDefaultTimeout(15000);
  collectErrors(gm, errors, "gm");
  await startAt(gm, server.base, "sol");
  const earth = gm.locator('.area-chart .body[aria-label^="Earth,"]').first();
  await earth.waitFor({ timeout: 30000 });
  await go(gm, "packs");
  const packs = gm.locator("[role=region][aria-label=Packs]");
  await packs.getByRole("button", { name: "Add the Traveller pack" }).click();
  await packs.locator("[aria-label=Proposal]").getByRole("button", { name: "Accept" }).click();
  await gm.waitForFunction(() => [...document.querySelectorAll("[data-pack]")].some((e) => e.dataset.pack === "sse.traveller"));
  await go(gm, "system");
  await earth.locator(".hit").click();
  const EARTH = `${decodeURIComponent(gm.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0]}/body:earth`;
  await desk(gm, "Edit");
  const drive = (c, a) => gm.evaluate(([x, y]) => globalThis.sse.drive(x, y), [c, a]);
  assert.equal((await drive("add_construct", { at: EARTH })).status, "done");
  const form = gm.locator("[data-add-construct]");
  await form.locator('[data-construct-design="kittiwake"]').click({ timeout: 60000 });
  await form.locator("[data-construct-name]").fill("Beowulf");
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 30000 }).catch(async () => assert.fail(await form.innerText()));
  const ship = await gm.locator("[data-ship-card]").getAttribute("data-ship-card");
  const popup = context.waitForEvent("page", { timeout: 3000 }).catch(() => null);
  await gm.getByRole("button", { name: "Share with players" }).click();
  (await popup)?.close();
  const link = await gm.locator("[data-players-link]").first().getAttribute("data-players-link");
  const known = async (eyes) => {
    await eyes.locator("[data-known-open]").first().click();
    const pop = gm.locator("[data-known-pop]");
    await pop.locator('[data-known-audience="everyone"] [data-known-step="known"]').click();
    await gm.keyboard.press("Escape");
    await pop.waitFor({ state: "detached", timeout: 5000 });
  };
  assert.equal((await drive("select", { address: EARTH })).status, "done");
  await known(gm.locator(".area-card span.known[data-known]:not([data-known-field])"));
  await go(gm, "system");
  await way(gm, "Ships and stations");
  await known(gm.locator('ul[aria-label="Constructs"] li', { hasText: "Beowulf" }));

  // The screen that stays: opened on the ship's display, and left.
  const held = await context.newPage();
  held.setDefaultTimeout(30000);
  await held.setViewportSize({ width: 1600, height: 900 });
  collectErrors(held, errors, "held");
  const url = new URL(link);
  url.searchParams.set("screen", "players.ship.screen.json");
  await held.goto(url.href);
  const D = "[data-ship-screen]";
  const phase = (want) => held.waitForSelector(`[data-ship-screen='${want}']`, { timeout: 60000 }).catch(async () => assert.fail(`the display is at ${await held.locator(D).getAttribute("data-ship-screen").catch(() => "nothing")}, not ${want}: ${await held.locator("body").innerText()}`));
  await phase("waiting");
  await shot(held, "1-waiting");
  step("up, with no ship to show");

  await go(gm, "system");
  await view(gm, "View style", "3D");
  await gm.locator("[data-send-view]").click();
  await view(gm, "View style", "Chart");
  assert.equal((await drive("select", { address: ship })).status, "done");
  const card = gm.locator("[data-ship-card]");
  await card.locator("[data-party-ship]").click();
  await card.locator('[data-party-ship][aria-pressed="true"]').waitFor();
  await phase("orbit");
  assert.match(await held.locator(D).innerText(), /Beowulf[\s\S]*Earth/i);
  await shot(held, "2-orbit");
  step("in orbit of Earth");

  await go(gm, "voyages");
  const ins = gm.locator(".insys");
  await gm.waitForFunction(() => document.querySelector(".insys [data-ship]")?.value === "party");
  await ins.locator('[data-pick-map] .body[aria-label^="Mars"]').first().dispatchEvent("pointerdown");
  await ins.locator("[data-flight-computer] [data-fly-this]").first().click({ timeout: 90000 });
  await ins.locator("[data-flight]").waitFor({ timeout: 60000 });
  await phase("cruise");
  assert.match(await held.locator(D).innerText(), /ARRIVES IN|LEAVES IN/);
  // Its path is drawn with the worlds' rings, though the date is the one it was parked at; and no words lie on others.
  await held.locator(`${D} [data-diamond]`).nth(3).waitFor({ state: "attached" });
  await held.locator(`${D} [data-ring$="body:earth"]`).waitFor({ state: "attached" });
  const over = await held.locator(`${D} svg text`).evaluateAll((all) => {
    const at = all.map((t) => ({ says: t.textContent, b: t.getBoundingClientRect() })).filter((t) => t.b.width > 0 && t.says.trim());
    return at.flatMap((a, i) => at.slice(i + 1).filter((c) => Math.min(a.b.right, c.b.right) - Math.max(a.b.left, c.b.left) > 3 && Math.min(a.b.bottom, c.b.bottom) - Math.max(a.b.top, c.b.top) > 0.45 * Math.min(a.b.height, c.b.height)).map((c) => `${a.says} | ${c.says}`));
  });
  assert.deepEqual(over, [], "words over words");
  await shot(held, "3-voyage");
  step("on its way, on the same screen");

  // Nobody at the table has Mars's orbit, but it is their own ship: the way there is drawn whole, with nothing measured
  // against a world their charts can't place.
  const says = await held.locator(D).innerText();
  assert.match(says, /MARS ON ARRIVAL/);
  assert.doesNotMatch(says, /CHART ENDS|NOT ON THE CHARTS|uncharted/i);
  assert.doesNotMatch(says, /SPEED|DISTANCE/);
  // The burn at the far end needs Mars's pull, so the tanks' share is the least it can be.
  assert.match(says, /OVER \d+% OF TANKS/);
  // Told of it, the same screen measures against it.
  await go(gm, "system");
  await desk(gm, "Edit");
  assert.equal((await drive("select", { address: EARTH.replace(/earth$/, "mars") })).status, "done");
  await known(gm.locator(".area-card span.known[data-known]:not([data-known-field])"));
  await held.waitForFunction(() => /AGAINST MARS/.test(document.querySelector("[data-ship-screen='cruise'][data-bound='Mars']")?.textContent ?? ""), null, { timeout: 60000 }).catch(async () => assert.fail(`never told of Mars: ${await held.locator(D).innerText()}`));
  assert.match(await held.locator(D).innerText(), /MARS ON ARRIVAL/);
  assert.doesNotMatch(await held.locator(D).innerText(), /OVER \d+%/);
  assert.match(await held.locator(D).innerText(), /SPEED[\s\S]*AGAINST MARS/);
  await shot(held, "3b-told-of-mars");
  step("told of Mars, and measured against it");

  // Another view sent to the table: this screen keeps the display.
  await go(gm, "system");
  await view(gm, "View style", "3D");
  await gm.locator("[data-send-view]").click();
  await held.waitForTimeout(2500);
  await phase("cruise");
  assert.equal(await held.locator(".s3d").count(), 0);

  // Another ship, that crosses between the stars: the same screen goes over to it. A small pack's, since no shipped one flies there.
  const starship = {
    format: "sse.pack/2", id: "test.starship", version: "1.0.0", kind: ["universe"], kernel_range: "^0.1", requires: [{ id: "sse.base-manifest", range: "^0.1" }], licence: "CC0-1.0",
    provides: { other: { templates: { templates: [{ id: "star_probe", kind: "ship", label: "Star probe", facts: { "construct.nav_ship": "test.probe" }, tags: ["construct", "ship"], explain: "a ship that crosses between stars" }] },
      nav_ships: { ships: { "test.probe": { name: "Star probe", accel_g: 1, sustained: true, exhaust_km_s: 100000, wet_t: 1000, dry_t: 100, reserve: 0.05, fuels: ["antimatter"], refuel: ["docking"] } } } } },
  };
  await more(gm, "Campaign…");
  const pd = gm.getByRole("dialog", { name: "Campaign" });
  await pd.getByLabel("File", { exact: true }).setInputFiles({ name: "starship.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(starship)) });
  await pd.getByRole("button", { name: "Add it to this campaign" }).click({ timeout: 30000 });
  await pd.getByText(/^Added\./).waitFor({ timeout: 30000 });
  await pd.getByRole("button", { name: "Close" }).first().click().catch(() => {});
  await go(gm, "constructs");
  const yard = gm.locator("[role=region][aria-label='Ships and stations']");
  await yard.locator("[data-add-here]").click();
  await yard.locator("[data-under]").selectOption(EARTH);
  await yard.locator("[data-template='star_probe']").click();
  await yard.locator("[data-name]").fill("Farwell");
  await yard.locator("[data-add]").click();
  const probe = yard.locator("[data-construct]", { hasText: "Farwell" });
  await probe.waitFor();
  if ((await probe.getAttribute("aria-pressed")) !== "true") await probe.click();
  await yard.locator("[data-party-ship]").click();
  // It has never flown, so it has no log: the screen says where it stands, not that there is no ship.
  await phase("still");
  assert.match(await held.locator(D).innerText(), /FARWELL[\s\S]*AT EARTH/);
  await go(gm, "voyages");
  await gm.locator("[data-scale-pick=stars]").click();
  const voy = gm.locator(".voy");
  await voy.locator("[data-leg=flight]").first().waitFor({ timeout: 60000 });
  await voy.locator("[data-next]").click();
  await voy.locator("[data-skip]").waitFor({ timeout: 30000 });
  await phase("stars");
  await desk(gm, "Play");
  await go(gm, "voyages");
  await gm.locator("[data-clock-jump]").click();
  await gm.locator("[data-jump-n]").fill("1");
  await gm.locator("[data-jump-unit]").selectOption("year");
  await gm.locator("[data-jump-go]").click();
  await held.waitForFunction(() => /% c/.test(document.querySelector("[data-ship-screen='stars']")?.textContent ?? ""), null, { timeout: 60000 }).catch(async () => assert.fail(await held.locator(D).innerText()));
  assert.match(await held.locator(D).innerText(), /FARWELL[\s\S]*ABOARD[\s\S]*AT HOME/);
  await shot(held, "5-between-the-stars");
  step("between the stars, on the same screen");

  // The campaign's old screens (TB1) are this one too: another pair on a vector tube, and it changes where it stands.
  const inkOf = () => held.locator(`${D} svg.display`).evaluate((e) => [getComputedStyle(e).getPropertyValue("--ink").trim().toUpperCase(), e.classList.contains("vector")]);
  assert.deepEqual(await inkOf(), ["#5CFF8A", false]);
  assert.equal((await drive("old_screens", { kind: "vector", ink: "#FFB547", second: "#7FD4FF" })).status, "done");
  await held.waitForFunction(() => document.querySelector("[data-ship-screen] svg.display.vector"), null, { timeout: 15000 });
  assert.deepEqual(await inkOf(), ["#FFB547", true]);
  await shot(held, "6-amber-vector");
  step("the campaign's colours, on the same screen");

  // The same on a phone's shape: nothing runs off its sides.
  await held.setViewportSize({ width: 390, height: 780 });
  await held.waitForTimeout(500);
  const off = await held.locator(`${D} svg text`).evaluateAll((all) => all.filter((t) => { const b = t.getBoundingClientRect(); return b.width > 0 && (b.left < -2 || b.right > innerWidth + 2); }).map((t) => t.textContent));
  assert.deepEqual(off, [], "words off the sides of a phone");
  await shot(held, "4-phone");

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("ship-display.e2e: ok");
} finally {
  server.kill();
}
