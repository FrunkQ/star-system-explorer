// Travelogues TL2 and TL3 (routes and the ride), against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/ride.e2e.mjs [--screens <dir>]
// The spaceflight history pack is served as the front door's `?spaceflight=` folder and Roll call turns the screens to
// 1 March 1985, with Voyager 2 between Saturn and Uranus. Followed on Chart 3D, the shutter keeps a postcard whose view
// record points at its route (TL2); the card's back lists the route's events from the flight log. Arrive by "Along the
// route" and Go there rides it (TL3): the ride waits for Ride, then sweeps the screen's date forward and stops at the
// log's first event with its own words and source mark, while the campaign's now stays where it was.
import "./chart-first.mjs";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { go, pinClock } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, shooter } from "./harness.mjs";

const PACK = "store-packs/sol-today";
if (!existsSync(join(PACK, "logs/index.json"))) {
  console.log("ride e2e: no logs/index.json in the pack; nothing to check");
  process.exit(0);
}
const { screens } = cli();
const shot = shooter(screens);
const server = await serve();

try {
  const browser = pinClock(await chromium.launch());
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  collectErrors(page, errors);
  await page.route((u) => u.pathname.startsWith("/sol-today/"), async (route) => {
    const rel = new URL(route.request().url()).pathname.slice("/sol-today/".length);
    const file = join(PACK, rel);
    if (!rel || rel.includes("..") || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    await route.fulfill({ status: 200, contentType: "application/json", body: readFileSync(file) });
  });
  await page.goto(`${server.base}?spaceflight=/sol-today/`);
  const panel = page.locator("[data-rollcall]");
  await panel.waitFor({ timeout: 60000 });
  await page.locator('.area-chart .body[aria-label^="Jupiter"]').first().waitFor({ timeout: 90000 });
  await go(page, "rollcall");
  await panel.waitFor({ timeout: 30000 });
  await panel.locator("[data-rollcall-date]").click();
  await panel.locator("[data-rollcall-type]").fill("1 March 1985");
  await panel.locator("[data-rollcall-type]").press("Enter");
  await page.waitForFunction(() => document.querySelector("[data-rollcall-date]")?.textContent?.trim() === "1 March 1985", null, { timeout: 30000 });

  // Voyager 2 followed on the chart, then on Chart 3D (a view with a camera, so the card is a postcard).
  await go(page, "system");
  const campaignNow = await page.locator("[data-campaign-now]").first().getAttribute("data-campaign-now");
  const v2 = page.locator('.area-chart [data-ship="voyager-2"]');
  await v2.waitFor({ state: "attached", timeout: 60000 });
  await v2.dispatchEvent("pointerdown");
  await page.locator('.area-chart [data-track="voyager-2"] path').first().waitFor({ state: "attached", timeout: 30000 });
  await page.getByRole("button", { name: "3D", exact: true }).first().click();
  await page.locator("[aria-roledescription='3D chart']").waitFor({ timeout: 30000 });
  // The wall opens on the card once Chart 3D has a camera to keep (before that the shutter says it has none).
  let walled = false;
  for (let i = 0; i < 30 && !walled; i++) {
    const took = await page.evaluate(() => window.sse.drive("take_postcard", {}));
    walled = took.status === "done" && (await page.waitForSelector("[data-postcard-back]", { state: "attached", timeout: 2000 }).then(() => true, () => false));
  }
  assert.ok(walled, "the postcard was taken and the wall opened on it");

  // TL2: the card's back names the route and lists its events from the log (nothing copied into the card).
  await page.locator("[data-postcard-turn]").first().click();
  const routeRow = page.locator("[data-postcard-route='voyager-2']");
  await routeRow.waitFor({ timeout: 15000 });
  await page.locator("[data-postcard-route-events] li").first().waitFor({ timeout: 30000 });
  const listed = await page.locator("[data-postcard-route-events] li").count();
  assert.ok(listed >= 1, "the route's events are listed");
  assert.match(await routeRow.innerText(), /Voyager 2/);
  assert.match(await page.locator("[data-postcard-back] h3").first().innerText(), /^Voyager 2/, "a route's card is named for its ship");
  // Arrive by: along the route, offered because the card shows one; its stops dial speaks of events.
  const arrive = page.locator("[data-postcard-arrive-by]");
  const opts = await arrive.locator("option").allInnerTexts();
  assert.ok(opts.includes("Along the route"), opts.join(" | "));
  await arrive.selectOption("route");
  await page.waitForFunction(() => document.querySelector("[data-postcard-arrive-line]")?.textContent === "Along the route.");
  assert.deepEqual(await page.locator("[data-postcard-dial=stops] option").allInnerTexts(), ["At each event", "One smooth ride"]);
  await shot(page, "1-route-on-the-back");

  // TL3: Go there rides it. It waits for Ride, then the screen's date moves on and stops at the log's first event.
  await page.locator(".foot .ctl", { hasText: "Go there" }).click();
  const ride = page.locator("[data-ride='voyager-2']");
  await ride.waitFor({ timeout: 30000 });
  await page.waitForFunction(() => document.querySelector("[data-ride-go]")?.textContent === "Ride", null, { timeout: 60000 });
  const at0 = Number(await ride.getAttribute("data-ride-at"));
  const stops = Number(await ride.getAttribute("data-ride-stops"));
  assert.ok(stops >= 2, `a start and at least one event to stop at (${stops})`);
  const date0 = await page.locator("[data-ruler-date]").first().innerText();
  await shot(page, "2-ride-waits");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => document.querySelector("[data-ride]")?.getAttribute("data-ride-stop") === "1", null, { timeout: 60000 });
  const at1 = Number(await ride.getAttribute("data-ride-at"));
  assert.ok(at1 > at0, `the date moved on (${at0} to ${at1})`);
  await page.waitForFunction((d) => document.querySelector("[data-ruler-date]")?.textContent !== d, date0, { timeout: 10000 });
  const caption = await page.locator("[data-ride-caption]").innerText();
  assert.match(caption, /\((recorded|estimated|authored|stated)\)/, `the event's own words and source mark: ${caption}`);
  assert.equal(await page.locator("[data-ride-go]").innerText(), "Go on");
  // At rest the chart catches up with the date (its reads go one at a time): the ship is at the event's world.
  await page.waitForTimeout(2000);
  await shot(page, "3-ride-first-stop");
  // The campaign's clock never moved: only the screen's date did.
  assert.equal(await page.locator("[data-campaign-now]").first().getAttribute("data-campaign-now"), campaignNow);
  // Back up returns to the start; Leave ends the ride.
  await page.locator("[data-ride-back]").click();
  await page.waitForFunction(() => document.querySelector("[data-ride]")?.getAttribute("data-ride-stop") === "0", null, { timeout: 10000 });
  await page.locator("[data-ride-leave]").click();
  await ride.waitFor({ state: "detached", timeout: 10000 });
  assert.deepEqual(errors, []);
  await browser.close();
  console.log(`ride e2e: ok (${listed} events listed, ${stops} rests)`);
} finally {
  server.kill();
}
