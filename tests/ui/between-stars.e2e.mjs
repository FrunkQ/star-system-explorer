// Craft between the stars, looked at side by side (BS1), against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/between-stars.e2e.mjs [--screens <dir>]. The Hail Mary drifts at 0.9 of light's speed, four beetles
// are let go of her there, and their engines light: each is where it was let go, metres from her, and can be stood beside.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, kernelAsk, more, pinClock } from "./nav.mjs";
import { trueOnly } from "./true.mjs";
import { chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";

trueOnly();
const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 3000 });
const step = (s) => console.log(`between stars e2e: ${s}`);

try {
  const browser = pinClock(await chromium.launch());
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(page);
  const workers = [];
  page.on("worker", (w) => workers.push(w));
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (m, ...rest) {
      if (typeof m?.request === "string" && m.request.includes('"ships_at"')) globalThis.shipsAsked = JSON.parse(m.request);
      return send.call(this, m, ...rest);
    };
  });
  await startAt(page, server.base);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  await more(page, "Campaign…");
  const file = page.getByRole("dialog", { name: "Campaign" });
  await file.getByLabel("File", { exact: true }).setInputFiles("store-packs/hail-mary/pack.json");
  await file.locator("[data-pack-check]").waitFor({ timeout: 120000 });
  await file.getByRole("button", { name: "Add it to this campaign" }).click();
  await file.getByText(/^Added\./).waitFor({ timeout: 120000 });
  await file.getByRole("button", { name: "Close", exact: true }).click();
  await go(page, "system");
  await more(page, "Make a system");
  await page.getByRole("dialog", { name: "Make a system" }).locator('[data-pack-system="tau_ceti"]').click();
  await desk(page, "Edit");
  const adrian = page.locator('.area-chart .body[aria-label^="Adrian"]').first();
  await adrian.waitFor({ timeout: 60000 });
  await adrian.locator(".hit").click();
  const drive = async (c, a) => {
    const r = await page.evaluate(([x, y]) => globalThis.sse.drive(x, y), [c, a]);
    assert.equal(r.status, "done", `${c}: ${JSON.stringify(r)}`);
  };
  await page.waitForTimeout(500);
  await drive("add_construct", {});
  const form = page.locator("[data-add-construct]");
  await form.locator('[data-construct-group="fan.hail-mary.beetles"]').click({ timeout: 60000 });
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 60000 });
  await page.waitForTimeout(2500);

  // More than one kernel may be running: the one that knows the ships is the page's.
  const asked = await page.evaluate(() => globalThis.shipsAsked);
  let own, ships;
  for (const w of workers.filter((x) => /kernel/.test(x.url()))) {
    ships = await kernelAsk([w], asked);
    if (ships.ships?.length) { own = [w]; break; }
  }
  const id = (name) => ships.ships.find((s) => s.name === name).construct;
  const ask = async (q, kind) => {
    const r = await kernelAsk(own, { system: asked.system, ...q });
    assert.equal(r.type, kind, JSON.stringify([q.op, r]).slice(0, 800));
    return r;
  };
  const [mary, four] = [id("Hail Mary"), ["John", "Paul", "George", "Ringo"]];
  // Seconds from the Big Bang are past what a number here holds: 320 at a time they are written as they are.
  const t = asked.at_s, [free, lit] = [t + 320, t + 640];
  const way = [0.7484811885651197, 0.6362090102803517, 0.1871202971412799];
  const [C, PC_KM] = [299792.458, 3.0856775814913673e13];
  const v = way.map((x) => x * 0.9 * C);
  // Hung in a ring round her hull, her nose along her flight, as the screen's own Attach leaves a carrier pointed.
  for (const [i, name] of four.entries()) {
    const [y, z] = [Math.cos((i * Math.PI) / 2), Math.sin((i * Math.PI) / 2)];
    await ask({ op: "mount_construct", address: id(name), on: mary, place: "outside", authored: true, at_s: t, berth: { at_m: [-6, 5 * y, 5 * z], x: [1, 0, 0], y: [0, 1, 0], out: [0, y, z] }, heading: { of: "orbit", x: [0, 1, 0], y: [0, 0, 1] } }, "construct_mounted");
  }
  await ask({ op: "log_flight", construct: mary, at_s: t, piece: { from_s: t, mark: "authored", state: { kind: "adrift", at_pc: [1, 0.5, -1.2], v_km_s: v, epoch_s: t } } }, "flight_logged");
  for (const name of four) await ask({ op: "release_construct", address: id(name), push_m_s: 0.1, at_s: t }, "construct_released");
  const off = async (at_s) => new Map((await ask({ op: "ships_at", at_s }, "ships_are")).elsewhere.map((s) => [s.name, s]));
  const drifting = await off(free);
  for (const name of four) {
    // Five metres out and a push of 0.1 m/s for 320 s of the map's time, on clocks 2.29 times slow.
    const r = Math.hypot(...drifting.get(name).near.r_m), slow = Math.sqrt(1 - 0.9 ** 2);
    const want = Math.hypot(6, 5 + 0.1 * 320 * slow);
    assert.ok(Math.abs(r - want) < 1, `${name} stands ${r} m off, not ${want}`);
    assert.equal(drifting.get(name).near.with, mary);
  }
  step(`let go: ${four.map((n) => Math.hypot(...drifting.get(n).near.r_m).toFixed(1)).join(", ")} m off`);
  const span = 1.2e8, d = (0.95 * C * span) / PC_KM;
  const at = [1, 0.5, -1.2].map((x, k) => x + (v[k] * 640) / PC_KM);
  for (const name of four) await ask({ op: "log_flight", construct: id(name), at_s: lit, piece: { from_s: lit, to_s: lit + span, mark: "planned", state: { kind: "between_stars", leg: { from: "a", to: "b", means: "flight", from_pc: at, to_pc: at.map((x, k) => x + way[k] * d), distance_pc: d, peak_beta: 0.95, coast: true, leaves: { v_km_s: v, accel_m_s2: 12 } } } } }, "flight_logged");
  const burning = await off(lit);
  for (const name of four) assert.ok(burning.get(name).burn?.throttle > 0 && burning.get(name).near.with === mary, name);

  // Stood beside: the ship by eye, then a beetle whose engine is lit, by eye and in infrared.
  const scope = decodeURIComponent(page.url()).match(/u:[^/]+\/sys:[\w@-]+/)[0];
  const to = (selected, at_s, band) => drive("go", { to: { scope, scale: "system", instrument: "sse.workspace.gm", selected, at_s, view: { style: "true", seen: "free", hud: false, ...(band ? { band } : {}) } } });
  const beside = async (who) => {
    await page.locator(".s3d").waitFor({ timeout: 60000 });
    await page.waitForTimeout(3000);
    await page.locator("[data-go-beside]").click({ timeout: 60000 });
    await page.waitForSelector(`.s3d[data-visiting="${who}"]`, { timeout: 90000 });
  };
  await to(mary, 320);
  await beside(mary);
  assert.equal(await page.locator(".s3d").getAttribute("data-frame"), `between:${mary}`);
  await page.waitForSelector(".s3d:not([data-sky-stars='0'])", { timeout: 120000 });
  await shot(page, "1-adrift");
  step("the Hail Mary among the stars");
  await to(id("John"), 640);
  await beside(id("John"));
  assert.equal(await page.locator(".s3d").getAttribute("data-visiting-burn"), "1");
  await shot(page, "2-john");
  await to(id("John"), 640, "infrared");
  await page.waitForSelector(`.s3d[data-visiting="${id("John")}"]`, { timeout: 90000 });
  await shot(page, "3-john-infrared");
  step("John, his engine lit");
  assert.deepEqual(errors, []);
  await browser.close();
} finally {
  server.kill();
}
