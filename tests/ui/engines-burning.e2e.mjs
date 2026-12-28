// A ship burning in True (TV12), against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/engines-burning.e2e.mjs [--screens <dir>]. A ship at Earth is given a torch's course to Mars. As it goes its
// engines burn, seen from beside it, by eye and in infrared; before it goes they are dark.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, kernelAsk, pinClock, view } from "./nav.mjs";
import { trueOnly } from "./true.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

trueOnly();
const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 2500 });
const step = (s) => console.log(`engines burning e2e: ${s}`);

try {
  const browser = pinClock(await chromium.launch());
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(gm);
  const workers = [];
  gm.on("worker", (w) => workers.push(w));
  // The page's own words to its kernel, for the date it is at.
  await gm.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (m, ...rest) {
      if (typeof m?.request === "string" && m.request.includes('"ships_at"')) globalThis.shipsAsked = JSON.parse(m.request);
      return send.call(this, m, ...rest);
    };
  });
  await startAt(gm, server.base, "sol");
  const earth = gm.locator('.area-chart .body[aria-label^="Earth,"]').first();
  await earth.waitFor({ timeout: 30000 });
  await earth.locator(".hit").click();
  const address = `${decodeURIComponent(gm.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0]}/body:earth`;
  const drive = (c, a) => gm.evaluate(([x, y]) => globalThis.sse.drive(x, y), [c, a]);
  assert.equal((await drive("add_construct", { at: address })).status, "done");
  const form = gm.locator("[data-add-construct]");
  await form.locator('[data-construct-design="kittiwake"]').click({ timeout: 60000 });
  await form.locator("[data-construct-name]").fill("Long Haul");
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 30000 });
  await desk(gm, "Edit");
  await gm.locator('[data-craft-state] [data-to-state]').first().click({ timeout: 30000 });
  await gm.waitForTimeout(1000);
  await desk(gm, "Explore");

  // Off to Mars under steady thrust in half an hour.
  const asked = await gm.evaluate(() => globalThis.shipsAsked);
  assert.ok(asked, "the page has asked where its ships are");
  const where = asked.system ? { system: asked.system } : { fixture: asked.fixture };
  // Seconds from the Big Bang are past what a number here holds, by up to a minute: a little later than now will do.
  asked.at_s += 192;
  // More than one kernel may be running: the one that knows the ship is the page's.
  let ships, own;
  for (const w of workers.filter((x) => /kernel/.test(x.url()))) {
    ships = await kernelAsk([w], asked);
    if (ships.ships?.length) { own = [w]; break; }
  }
  const ship = ships.ships?.find((s) => s.source === "record");
  assert.ok(ship, JSON.stringify([asked, ships, workers.map((w) => w.url())]).slice(0, 1200));
  const day = 86400;
  const course = { from: "Earth", to: "Mars", course: "torch", wait_days: 1 / 48, home_days: 6, means: "course" };
  const leg = { from_s: asked.at_s, to_s: asked.at_s + 6 * day, mark: "planned", state: { kind: "course", course: { kind: "planned", course } } };
  const said = await kernelAsk(own, { op: "commit_flight", construct: ship.construct, legs: [leg], accel_g: 1, at_s: asked.at_s, ...where });
  assert.equal(said.type, "flight_committed", JSON.stringify(said).slice(0, 600));
  const then = await kernelAsk(own, { ...asked, at_s: asked.at_s + 2400 });
  step(JSON.stringify(then.ships.find((s) => s.construct === ship.construct)).slice(0, 500));

  await gm.locator("[data-go-beside]").click({ timeout: 60000 });
  await gm.waitForSelector(".s3d[data-visiting]", { timeout: 90000 });
  assert.equal(await gm.locator(".s3d").getAttribute("data-visiting-burn"), null, "it has not gone yet");
  await shot(gm, "1-before");
  // An hour on.
  const ruler = gm.getByRole("combobox", { name: "Step", exact: true });
  await ruler.selectOption("hour");
  await gm.getByRole("button", { name: /^Forward (1|an|one)? ?hour/i }).click();
  await gm.waitForSelector(".s3d[data-visiting-burn]", { timeout: 60000 });
  await shot(gm, "2-burning");
  await view(gm, "Lens", "Infrared");
  await gm.waitForSelector("[data-heat-key]");
  await shot(gm, "3-infrared");
  // From far off each engine is a point, in the same colours.
  await gm.mouse.move(640, 300);
  for (let i = 0; i < 24; i++) await gm.mouse.wheel(0, 240);
  await shot(gm, "4-infrared-far");
  assert.deepEqual(errors, [], `page errors: ${errors.join("; ")}`);
  await browser.close();
  console.log("engines-burning.e2e: ok");
} finally {
  server.kill();
}
