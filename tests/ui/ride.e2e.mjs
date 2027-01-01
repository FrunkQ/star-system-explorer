// Travelogues TL2 and TL3 (routes and the ride), against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/ride.e2e.mjs [--screens <dir>]
// The spaceflight history pack is served as the front door's `?spaceflight=` folder and Roll call turns the screens to
// 1 March 1985, with Voyager 2 between Saturn and Uranus. Followed on Chart 3D, the shutter keeps a postcard whose view
// record points at its route (TL2); the card's back lists the route's events from the flight log. Arrive by "Along the
// route" and Go there rides it (TL3): the ride waits for Ride, then sweeps the screen's date forward and stops at the
// log's first event with its own words and source mark, while the campaign's now stays where it was. Sent outside
// (TL7), the card names the history pack for its route and carries no copy of the log. The pack's Missions set (TL6)
// is on the wall, placed in this campaign's Sol, and its Voyager 2 card rides the whole route.
import "./chart-first.mjs";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { go, pinClock, view } from "./nav.mjs";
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
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  collectErrors(page, errors);
  await page.route((u) => u.pathname.startsWith("/sol-today/"), async (route) => {
    const rel = new URL(route.request().url()).pathname.slice("/sol-today/".length);
    const file = join(PACK, rel);
    if (!rel || rel.includes("..") || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    await route.fulfill({ status: 200, contentType: "application/json", body: readFileSync(file) });
  });
  // A flight's track can be held back (below), as a slow machine would.
  await page.addInitScript(() => {
    const held = [];
    window.__tracksHeld = () => held.length;
    window.__letTracks = () => ((window.__holdTrack = false), held.splice(0).forEach((f) => f()));
    const W = window.Worker;
    window.Worker = class extends W {
      #asked = new Set();
      postMessage(m, ...rest) {
        if (window.__holdTrack && m?.id !== undefined && JSON.stringify(m).includes("flight_track")) this.#asked.add(m.id);
        return super.postMessage(m, ...rest);
      }
      addEventListener(type, f, ...rest) {
        if (type !== "message") return super.addEventListener(type, f, ...rest);
        return super.addEventListener(type, (e) => (window.__holdTrack && this.#asked.has(e.data?.id) ? held.push(() => f(e)) : f(e)), ...rest);
      }
    };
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
  await view(page, "View style", "3D");
  await page.locator("[aria-roledescription='3D chart']").waitFor({ timeout: 30000 });
  // The wall opens on the card once Chart 3D has a camera to keep (before that the shutter says it has none).
  let walled = false;
  let taken = 0;
  for (let i = 0; i < 30 && !walled; i++) {
    const took = await page.evaluate(() => window.sse.drive("take_postcard", {}));
    if (took.status === "done") taken++;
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
  const rides = await page.locator("[data-ride] [data-speed-mark]").getAttribute("data-speed-mark", { timeout: 20000 });
  await page.waitForFunction(() => document.querySelector("[data-ride]")?.getAttribute("data-ride-stop") === "1", null, { timeout: 60000 });
  const at1 = Number(await ride.getAttribute("data-ride-at"));
  assert.ok(at1 > at0, `the date moved on (${at0} to ${at1})`);
  await page.waitForFunction((d) => document.querySelector("[data-ruler-date]")?.textContent !== d, date0, { timeout: 10000 });
  assert.match(rides, /^\d.* a second$/, `it says how fast the date goes by: ${rides}`);
  assert.equal(await page.locator("[data-ride] [data-speed-mark]").count(), 0, "and nothing at a stop");
  const caption = await page.locator("[data-ride-caption]").innerText();
  assert.match(caption, /\((recorded|estimated|authored|stated)\)/, `the event's own words and source mark: ${caption}`);
  // What it says covers none of the view's own buttons.
  const covered = await page.evaluate(() => {
    const say = document.querySelector("[data-ride-caption]").getBoundingClientRect();
    return [...document.querySelectorAll("main button")].filter((b) => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.left < say.right && r.right > say.left && r.top < say.bottom && r.bottom > say.top;
    }).map((b) => b.textContent || b.getAttribute("aria-label"));
  });
  assert.deepEqual(covered, []);
  assert.equal(await page.locator("[data-ride-go]").innerText(), "Go on");
  // At rest the chart catches up with the date (its reads go one at a time): the ship is at the event's world.
  await page.waitForTimeout(2000);
  await shot(page, "3-ride-first-stop");
  // The campaign's clock never moved: only the screen's date did.
  assert.equal(await page.locator("[data-campaign-now]").first().getAttribute("data-campaign-now"), campaignNow);
  // Any picture along the way may be the card's (Alex 31 Dec 2026): the one in front becomes its face and where a press
  // on it opens, the ride waits there, and the card keeps its name, its route and its ride.
  const picked = await page.locator("[data-ruler-date]").first().innerText();
  const named = await page.locator("[data-ride] .what").innerText();
  await page.locator("[data-ride-pick]").click();
  assert.match(await page.locator("[data-ride-picked]").innerText(), /^Its picture now\./);
  await shot(page, "3b-picture-picked");
  // Back up returns to the start; Leave ends the ride.
  await page.locator("[data-ride-back]").click();
  await page.waitForFunction(() => document.querySelector("[data-ride]")?.getAttribute("data-ride-stop") === "0", null, { timeout: 10000 });
  await page.locator("[data-ride-leave]").click();
  await ride.waitFor({ state: "detached", timeout: 10000 });

  // A press on it is straight there, at the moment picked, with no ride; Go there still plays the journey.
  await go(page, "postcards");
  const mine = page.locator('[data-postcard-row="campaign"]');
  assert.equal(await mine.locator("[data-postcard-tile]").count(), taken, "the same card, not another");
  await mine.getByRole("button", { name: `Go to ${named}`, exact: true }).click();
  await page.locator("[aria-roledescription='3D chart']").waitFor({ timeout: 30000 });
  await page.waitForTimeout(1500);
  assert.equal(await page.locator("[data-ride]").count(), 0, "it opens where it was picked; it does not ride");
  assert.equal(await page.locator("[data-ruler-date]").first().innerText(), picked, "at the date it was picked");
  await go(page, "postcards");
  await mine.locator("[data-postcard-tile]").filter({ has: page.getByText(new RegExp(`${named}$`)) }).click();
  await page.locator("[data-postcard-turn]").first().click();
  await page.locator("[data-postcard-front='picked']").waitFor({ timeout: 10000 });
  assert.equal(await page.locator("[data-postcard-route='voyager-2']").count(), 1, "its route is still on its back");
  await page.locator("[data-postcard-route-front]").click();
  await page.locator("[data-postcard-front='route']").waitFor({ timeout: 10000 });
  await page.locator("[data-postcard-close]").click();

  // TL7: sent outside, a route held from a pack goes as that pack named, never as a copy of its log.
  await go(page, "postcards");
  await page.locator('[data-postcard-row="campaign"] [data-postcard-tile]').first().click();
  await page.locator("[data-postcard-turn]").first().click();
  await page.locator("[data-postcard-back]").getByRole("button", { name: "Send" }).click();
  const box = page.locator("[data-postcard-sendbox]");
  await box.locator("[data-postcard-whatgoes]").waitFor({ timeout: 30000 });
  assert.match(await box.locator("[data-postcard-whatgoes]").innerText(), /names sse\.sol-today for its route/);
  const [download] = await Promise.all([page.waitForEvent("download"), box.locator("[data-postcard-file]").click()]);
  const sent = JSON.parse(readFileSync(await download.path(), "utf8"));
  assert.ok(sent.world.packs.some((p) => p.id === "sse.sol-today"), "the history pack is named as needed");
  assert.equal(sent.world.flight, undefined, "a pack's flight log is not copied into the card");
  assert.equal(sent.bookmark.route.ship, "voyager-2");
  await box.getByRole("button", { name: "Close" }).click();

  // A card put down while its route is still being read is let go of quietly: the late answer asks nothing of it.
  await page.evaluate(() => (window.__holdTrack = true));
  await page.locator("[data-postcard-back]").getByRole("button", { name: "Turn over" }).click();
  await page.locator("[data-postcard-turn]").first().click();
  await page.waitForFunction(() => window.__tracksHeld() > 0, null, { timeout: 30000 });
  await page.locator("[data-postcard-close]").click();
  await page.locator("[data-postcard-back]").waitFor({ state: "detached", timeout: 10000 });
  await page.evaluate(() => window.__letTracks());
  await page.waitForTimeout(200);
  assert.deepEqual(errors, [], "a late route finds its card gone");

  // A card put down while its picture is still drawing: the picture lands on nothing, and says nothing (1 Jan 2027).
  await page.locator('[data-postcard-row="campaign"] [data-postcard-tile]').first().click();
  await page.locator("[data-postcard-close]").click();
  await page.waitForTimeout(6000);
  assert.deepEqual(errors, [], "a card closed while it draws");

  // TL6: the pack's Missions set is on the wall, placed in this campaign's Sol: a card per flight worth riding, each
  // with its stamp. Voyager 2's card can be gone to here, and arrives along its whole route.
  const missions = page.locator('[data-postcard-row="set:sse.sol-today.missions"] [data-postcard-tile]');
  await missions.first().waitFor({ timeout: 30000 });
  const shown = await missions.count();
  assert.ok(shown >= 2, `the Missions set shows its cards (${shown})`);
  assert.equal(await page.locator('[data-postcard-row="set:sse.sol-today.missions"] [data-postcard-press] img').count(), shown, "each with its stamp");
  await page.locator('[data-postcard-row="set:sse.sol-today.missions"] [data-postcard-tile="sse.sol-today.missions.voyager-2"]').click();
  await page.locator("[data-postcard-go]").waitFor({ timeout: 15000 });
  assert.match(await page.locator("[data-postcard-go]").innerText(), /▶ Go there/, "a travelogue, reachable in this campaign");
  await shot(page, "4-missions-card");
  await page.locator("[data-postcard-go]").click();
  await page.locator("[data-ride='voyager-2']").waitFor({ timeout: 30000 });
  await page.waitForFunction(() => document.querySelector("[data-ride-go]")?.textContent === "Ride", null, { timeout: 60000 });
  await page.locator("[data-ride-leave]").click();
  assert.deepEqual(errors, []);
  await browser.close();
  console.log(`ride e2e: ok (${listed} events listed, ${stops} rests)`);
} finally {
  server.kill();
}
