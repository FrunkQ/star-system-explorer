// Flying on the clock (TV10, ship flight design section 10) in a real browser, against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/flight.e2e.mjs [--screens <dir>]. The Solar System with the
// Traveller pack; a far trader at Earth is the party's ship. Voyages charts Earth to Mars, then on to Ceres (the
// itinerary); Fly commits it and nothing moves at the press; Cancel says what it does now and its risk; the GM's Put
// back undoes it; Fly again, Skip to arrival carries the ship to Mars on the campaign's clock and fuel comes off there.
// The Flight HUD (TV6): on the chart, the followed ship's figures from the kernel, each with its Why?, the light delay
// on its card, and the HUD's tick boxes (Enable HUD off shows none; Flight unticked hides the figures).
import "./chart-first.mjs";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { cameraBox, go, more, pinClock, orbitsInALine, view } from "./nav.mjs";
import { chromium, cli, collectErrors, drive, startAt, serve } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const base = server.base;
const shot = async (page, n) => {
  if (screens) (mkdirSync(screens, { recursive: true }), await page.screenshot({ path: `${screens}/${n}.png`, fullPage: true }));
};

try {
  const browser = pinClock(await chromium.launch());
  const errors = [];
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 });
  const gm = await context.newPage();
  collectErrors(gm, errors);
  await startAt(gm, base, "sol");
  const earthDot = gm.locator('.area-chart .body[aria-label^="Earth,"]').first();
  await earthDot.waitFor({ timeout: 20000 });
  await go(gm, "packs");
  const packs = gm.locator("[role=region][aria-label=Packs]");
  await packs.getByRole("button", { name: "Add the Traveller pack" }).click();
  await packs.locator("[aria-label=Proposal]").getByRole("button", { name: "Accept" }).click();
  await gm.waitForFunction(() => [...document.querySelectorAll("[data-pack]")].some((e) => e.dataset.pack === "sse.traveller"));
  await go(gm, "system");
  await earthDot.waitFor({ timeout: 20000 });
  await earthDot.locator(".hit").click();

  // The party's ship: a far trader added at Earth.
  await go(gm, "voyages");
  await orbitsInALine(gm);
  const ins = gm.locator(".insys");
  await gm.waitForFunction(() => [...document.querySelectorAll(".insys [data-place]")].some((e) => e.getAttribute("aria-label") === "Mars"), null, { timeout: 60000 });
  const place = (n) => gm.evaluate((n) => [...document.querySelectorAll(".insys [data-place]")].find((e) => e.getAttribute("aria-label") === n)?.getAttribute("data-place"), n);
  const [earth, mars, ceres] = [await place("Earth"), await place("Mars"), await place("Ceres")];
  await go(gm, "constructs");
  const desk = gm.locator("[role=region][aria-label='Ships and stations']");
  await desk.locator("[data-add-here]").click();
  await desk.locator("[data-under]").selectOption(earth);
  await desk.locator("[data-template='far_trader']").click();
  await desk.locator("[data-name]").fill("Beowulf");
  await desk.locator("[data-add]").click();
  const row = desk.locator("[data-construct]", { hasText: "Beowulf" });
  await row.waitFor({ timeout: 15000 });
  const ship = await row.getAttribute("data-construct");
  if ((await row.getAttribute("aria-pressed")) !== "true") await row.click();
  await desk.locator("[data-party-ship]").click();
  await desk.locator("[data-party]").first().waitFor();

  // Earth to Mars, then on to Ceres: each stop charted from the one before.
  await go(gm, "voyages");
  await orbitsInALine(gm);
  await gm.waitForFunction(() => (document.querySelector(".insys [data-ship]")?.value ?? "") === "party", null, { timeout: 15000 });
  await ins.locator(`[data-place='${mars}']`).dispatchEvent("click");
  await gm.waitForFunction((m) => document.querySelector(".insys")?.getAttribute("data-voyage")?.endsWith(`>${m}`), mars, { timeout: 60000 });
  await ins.locator("[data-add-stop]").click();
  await ins.locator(`[data-place='${ceres}']`).dispatchEvent("click");
  await ins.locator(`[data-stop='${ceres}']`).waitFor({ timeout: 5000 });
  await gm.waitForFunction(() => document.querySelectorAll(".insys [data-later-leg]").length >= 1 || !!document.querySelector(".insys [data-later-note]"), null, { timeout: 90000 });
  if (await ins.locator("[data-later-note]").count()) console.log(`later stop: ${await ins.locator("[data-later-note]").innerText()}`);
  assert.match(await ins.locator("h3").first().innerText(), /Earth to Mars, then Ceres/);
  await shot(gm, "tv10-itinerary");

  // Fly commits it: Beowulf has not moved, and the flight panel says where it is on the clock.
  await ins.locator("[data-next]").click();
  await ins.locator("[data-flight]").waitFor({ timeout: 30000 });
  assert.match(await ins.locator("h3").first().innerText(), /Beowulf: Earth to Mars, then Ceres/);
  assert.match(await ins.locator("[data-flight-words]").innerText(), /^(Waiting at Earth|On its way to Mars)/);
  const risk = await ins.locator("[data-risk]").getAttribute("data-risk");
  assert.ok(["safe", "high"].includes(risk), risk);
  await shot(gm, "tv10-flying");

  // The Flight HUD (TV6): skip on, so Beowulf is under way with Ceres still ahead; follow Beowulf on the chart and its
  // figures come, read by the kernel from its log (before it leaves, a ship's log has not begun, so it is not charted).
  await ins.locator("[data-skip]").click();
  await gm.waitForFunction(() => ["flying", "stopped"].includes(document.querySelector(".insys")?.getAttribute("data-flight-stage") ?? ""), null, { timeout: 30000 });
  await go(gm, "system");
  const mark = gm.locator(`.area-chart [data-ship="${ship}"]`);
  await mark.waitFor({ state: "attached", timeout: 30000 });
  await mark.dispatchEvent("pointerdown");
  const hud = gm.locator(`[data-flight-hud="${ship}"]`);
  await hud.waitFor({ timeout: 30000 });
  for (const id of ["dv_tanks", "dv_needed", "next_burn"]) assert.equal(await hud.locator(`[data-figure="${id}"]`).count(), 1, `${id} on the HUD`);
  assert.match(await hud.locator('[data-figure="dv_tanks"] dd').innerText(), /m\/s$/);
  assert.match(await hud.locator('[data-figure="next_burn"] dt').innerText(), /burn/i);
  // Its card says the light delay to its home, and another target can be chosen.
  const light = gm.locator(`[data-ship-card="${ship}"] [data-light-delay]`);
  await light.waitFor({ timeout: 15000 });
  assert.match(await light.innerText(), /\d+ (s|ms|min)/);
  await shot(gm, "tv6-flight-hud");
  // Why? ticked: each figure says how it was worked out; the Δv in the tanks names the staging block.
  const tick = async (id, on) => {
    const hud = await cameraBox(gm, "hud");
    const box = hud.locator(`[data-hud-element="${id}"]`);
    if ((await box.isChecked()) !== on) await box.click();
  };
  await tick("why", true);
  await hud.locator('[data-why="dv_tanks"]').waitFor({ timeout: 5000 });
  assert.match(await hud.locator('[data-why="dv_tanks"]').innerText(), /sse\.ship\.stage_dv/);
  await shot(gm, "tv6-flight-hud-why");
  // Flight unticked: the figures go; ticked again they come back. Enable HUD off: nothing, the ticks kept.
  await tick("flight", false);
  await hud.waitFor({ state: "detached", timeout: 5000 });
  await tick("flight", true);
  await hud.waitFor({ timeout: 15000 });
  await gm.keyboard.press("Escape");
  await view(gm, "HUD", "Off");
  await hud.waitFor({ state: "detached", timeout: 5000 });
  await view(gm, "HUD", "Names and lines");
  await hud.waitFor({ timeout: 15000 });
  assert.equal(await gm.locator('[data-why="dv_tanks"]').count(), 1, "the Why? tick was kept while the HUD was off");
  await tick("why", false);
  await gm.keyboard.press("Escape");
  await go(gm, "voyages");
  await orbitsInALine(gm);

  // The GM puts it back: as if it had not left, with a line in the log.
  await ins.locator("[data-put-back]").click();
  await ins.locator("[data-change-note]").waitFor({ timeout: 15000 });
  assert.match(await ins.locator("[data-change-note]").innerText(), /^Put back: Beowulf is at Earth/);
  assert.equal(await ins.locator("[data-flight]").count(), 0);
  assert.equal(await ins.getAttribute("data-flight-stage"), "stayed");

  // Fly again, this time to Mars only, and Cancel mid-flight: the ship is left drifting, with the risk said.
  await gm.waitForFunction(() => document.querySelector(".insys [data-next]") && !document.querySelector(".insys [data-next]").disabled, null, { timeout: 30000 });
  while (await ins.locator("[data-stop] .x").count()) await ins.locator("[data-stop] .x").first().click();
  await ins.locator("[data-next]").click();
  await ins.locator("[data-flight]").waitFor({ timeout: 30000 });
  assert.equal(await ins.locator("[data-change-note]").count(), 0, "Fly clears the last change's note");
  // The Play desk's clock carries it out from its leaving second, an hour at a time, until it is under way.
  await drive(gm, "desk", { desk: "run" });
  await go(gm, "voyages");
  const stageNow = () => ins.getAttribute("data-flight-stage");
  for (let i = 0; i < 40 && (await stageNow()) !== "flying"; i++) {
    await gm.locator('[data-clock-step="hour"]').click();
    await gm.waitForTimeout(200);
  }
  assert.equal(await stageNow(), "flying");
  await ins.locator("[data-cancel]").click();
  await ins.locator("[data-change-note]").waitFor({ timeout: 15000 });
  // The kernel words a cancel (FL1): left on its course round the star, with the risk said.
  assert.match(await ins.locator("[data-change-note]").innerText(), /round the star.* \(High risk\)/);
  assert.equal(await stageNow(), "drifting");
  await shot(gm, "tv10-cancelled");
  // VS1: adrift, the computer charts from the drift itself, and a coasting course from there is flown like any other.
  await ins.locator("[data-adrift]").waitFor({ timeout: 15000 });
  const course = ins.locator('[data-fly-this^="cheapest"]').first();
  await ins.locator("[data-fly-this]").first().waitFor({ timeout: 60000 });
  console.log("from the drift:", await ins.locator("[data-course]").evaluateAll((r) => r.map((e) => `${e.dataset.course}:${e.dataset.offered}`).join(" ")));
  await shot(gm, "vs1-adrift-courses");
  // VS2: a steady burn from the drift. It stops what it was doing, turns, and burns for Mars; the computer says so.
  await ins.locator('[data-fly-this="hard_burn"]').click();
  await ins.locator("[data-flight]").waitFor({ timeout: 30000 });
  assert.equal(await ins.locator("[data-fly-note]").count(), 0);
  assert.match(await ins.locator("[data-flight-words]").innerText(), /^(Leaving its drift now for Mars|On its way to Mars)/);
  await drive(gm, "desk", { desk: "run" });
  await go(gm, "voyages");
  await gm.locator('[data-clock-step="hour"]').click();
  await gm.waitForFunction(() => document.querySelector(".insys")?.getAttribute("data-flight-stage") === "flying", null, { timeout: 30000 });
  await shot(gm, "vs2-burning-from-drift");
  // Broken off again, it drifts again, and a coasting course from there is flown the same way.
  await ins.locator("[data-cancel]").click();
  await gm.waitForFunction(() => document.querySelector(".insys")?.getAttribute("data-flight-stage") === "drifting", null, { timeout: 30000 });
  await ins.locator("[data-fly-this]").first().waitFor({ timeout: 60000 });
  await course.click();
  await ins.locator("[data-flight]").waitFor({ timeout: 30000 });
  assert.equal(await ins.locator("[data-fly-note]").count(), 0);
  assert.match(await ins.locator("[data-flight-words]").innerText(), /^(Drifting until its burn: leaves for Mars|Leaving its drift now for Mars|On its way to Mars)/);
  await shot(gm, "vs1-flown-from-drift");
  await drive(gm, "desk", { desk: "build" });

  // And a flight flown to the end: Skip to arrival is a jump of the campaign's clock; fuel comes off at the arrival.
  // Put down and taken up again, the ship is still on the flight it left its drift on (P3D1).
  await go(gm, "constructs");
  await row.click();
  await desk.locator("[data-party-ship]").click(); // no longer the party's ship
  await desk.locator('[data-party-ship][aria-pressed="false"]').click(); // the party's ship again
  await desk.locator('[data-party-ship][aria-pressed="true"]').waitFor();
  await go(gm, "voyages");
  await orbitsInALine(gm);
  await gm.waitForFunction(() => (document.querySelector(".insys [data-ship]")?.value ?? "") === "party", null, { timeout: 15000 });
  await ins.locator("[data-flight]").waitFor({ timeout: 30000 });
  assert.match(await ins.locator("[data-flight-words]").innerText(), /for Mars|to Mars/);
  await ins.locator("[data-skip]").click();
  await ins.locator("[data-land-here]").waitFor({ timeout: 30000 });
  assert.match(await ins.locator("[data-arrived]").innerText(), /Beowulf is at Mars/);
  assert.equal(await ins.getAttribute("data-flight-stage"), "arrived", "the campaign's clock carried it there");
  await ins.locator("[data-drawn]").waitFor({ timeout: 30000 });
  assert.match(await ins.locator("[data-drawn]").innerText(), /^Tanks now: /);
  await shot(gm, "tv10-arrived");

  // Between the stars (VS1): an antimatter ship under its own engines has a place on the star map and a speed on every
  // date; cancelled part way it drifts on from there. The ship is a small pack's, since no shipped template flies there.
  const starship = {
    format: "sse.pack/2", id: "test.starship", version: "1.0.0", kind: ["universe"], kernel_range: "^0.1", requires: [{ id: "sse.base-manifest", range: "^0.1" }], licence: "CC0-1.0",
    provides: { other: { templates: { templates: [{ id: "lane_runner", kind: "ship", label: "Lane runner", facts: { "construct.nav_ship": "test.runner" }, tags: ["construct", "ship"], explain: "a ship that goes faster than light" }, { id: "star_probe", kind: "ship", label: "Star probe", facts: { "construct.nav_ship": "test.probe" }, tags: ["construct", "ship"], explain: "a ship that crosses between stars" }] },
      ftl_rules: [{ id: "test.warp", name: "Test drive", family: "formula", duration: { form: "formula", times_light: 1, power: 1 }, messages: { by: "ships" }, fictional: true }],
      nav_ships: { ships: { "test.runner": { name: "Lane runner", accel_g: 1, sustained: false, exhaust_km_s: 100, wet_t: 120, dry_t: 100, refuel: ["docking"], ftl: { rule: "test.warp", rating: 50, fuel_t_per_pc: 1, tank_t: 12 } }, "test.probe": { name: "Star probe", accel_g: 1, sustained: true, exhaust_km_s: 100000, wet_t: 1000, dry_t: 100, reserve: 0.05, fuels: ["antimatter"], refuel: ["docking"] } } } } },
  };
  await more(gm, "Campaign…");
  const pd = gm.getByRole("dialog", { name: "Campaign" });
  await pd.getByLabel("File", { exact: true }).setInputFiles({ name: "starship.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(starship)) });
  await pd.getByRole("button", { name: "Add it to this campaign" }).click({ timeout: 30000 });
  await pd.getByText(/^Added\./).waitFor({ timeout: 30000 });
  await pd.getByRole("button", { name: "Close" }).first().click().catch(() => {});
  await go(gm, "constructs");
  await desk.locator("[data-add-here]").click();
  await desk.locator("[data-under]").selectOption(earth);
  await desk.locator("[data-template='star_probe']").click();
  await desk.locator("[data-name]").fill("Farwell");
  await desk.locator("[data-add]").click();
  const probe = desk.locator("[data-construct]", { hasText: "Farwell" });
  await probe.waitFor({ timeout: 15000 });
  if ((await probe.getAttribute("aria-pressed")) !== "true") await probe.click();
  await desk.locator("[data-party-ship]").click();
  const jumpClock = async (n, unit) => {
    await gm.locator("[data-clock-jump]").click();
    await gm.locator("[data-jump-n]").fill(String(n));
    await gm.locator("[data-jump-unit]").selectOption(unit);
    await gm.locator("[data-jump-go]").click();
  };
  await go(gm, "voyages");
  await gm.locator("[data-scale-pick=stars]").click();
  const voy = gm.locator(".voy");
  await voy.locator("[data-leg=flight]").first().waitFor({ timeout: 60000 });
  await voy.locator("[data-next]").click();
  await voy.locator("[data-skip]").waitFor({ timeout: 30000 });
  await drive(gm, "desk", { desk: "run" });
  await go(gm, "voyages");
  await gm.locator("[data-clock-jump]").click();
  await gm.locator("[data-jump-n]").fill("1");
  await gm.locator("[data-jump-unit]").selectOption("year");
  await gm.locator("[data-jump-go]").click();
  const craft = voy.locator("[data-ship-between]");
  await craft.waitFor({ timeout: 30000 });
  assert.equal(await craft.getAttribute("data-ship-between"), "between_stars");
  // At its leaving second it stands still; a year on it is well up to speed.
  await gm.waitForFunction(() => /% of light/.test(document.querySelector("[data-ship-speed]")?.textContent ?? ""), null, { timeout: 30000 });
  assert.match(await voy.locator("[data-ship-speed]").innerText(), /Farwell is between the stars at [\d.]+% of light/);
  await shot(gm, "vs1-between-stars");
  await voy.locator("[data-cancel]").click();
  await gm.waitForFunction(() => document.querySelector("[data-ship-between]")?.getAttribute("data-ship-between") === "adrift", null, { timeout: 30000 });
  assert.match(await voy.locator("[data-change-note]").innerText(), /drifts on between the stars at [\d.]+% of light speed/);
  assert.match(await voy.locator("[data-ship-speed]").innerText(), /Farwell drifts between the stars at [\d.]+% of light/);
  assert.equal(await voy.locator("[data-logged]").count(), 0, "the old arrival is not still promised");
  await shot(gm, "vs1-adrift-between-stars");
  // VS2: the computer charts from the drift itself: here it makes for the nearest star it has not been to.
  await voy.locator("[data-drift]").waitFor({ timeout: 30000 });
  await gm.waitForFunction(() => /braking to a stop|carrying on from the speed/.test(document.querySelector("[data-leg=flight]")?.textContent ?? ""), null, { timeout: 60000 });
  console.log("from the drift between the stars:", await voy.locator("[data-leg]").first().innerText());
  await shot(gm, "vs2-charted-from-drift-between-stars");
  await voy.locator("[data-next]").click();
  await voy.locator("[data-skip]").waitFor({ timeout: 30000 });
  await jumpClock(30, "day");
  await gm.waitForFunction(() => document.querySelector("[data-ship-between]")?.getAttribute("data-ship-between") === "between_stars", null, { timeout: 30000 });
  assert.match(await voy.locator("[data-ship-speed]").innerText(), /Farwell is between the stars at [\d.]+% of light/);
  await shot(gm, "vs2-flying-from-drift-between-stars");

  // Faster than light (YD16), by the rule each universe has: a drive with a speed is somewhere on every date, and
  // cancelled it drops out there; a jump cannot be stopped, and Cancel says so.
  const crossWith = async (template, name) => {
    await go(gm, "constructs");
    await desk.locator("[data-add-here]").click();
    await desk.locator("[data-under]").selectOption(earth);
    await desk.locator(`[data-template='${template}']`).click();
    await desk.locator("[data-name]").fill(name);
    await desk.locator("[data-add]").click();
    const it = desk.locator("[data-construct]", { hasText: name });
    await it.waitFor({ timeout: 15000 });
    if ((await it.getAttribute("aria-pressed")) !== "true") await it.click();
    await desk.locator("[data-party-ship]").click();
    await go(gm, "voyages");
    await gm.locator("[data-scale-pick=stars]").click();
  };
  await crossWith("lane_runner", "Quickstep");
  await voy.locator("[data-leg=ftl]").first().waitFor({ timeout: 60000 });
  assert.match(await voy.locator("[data-leg=ftl]").first().innerText(), /at 50 times light/);
  await voy.locator("[data-next]").click();
  await voy.locator("[data-skip]").waitFor({ timeout: 30000 });
  await jumpClock(5, "day");
  await gm.waitForFunction(() => /50 times the speed of light/.test(document.querySelector("[data-ship-speed]")?.textContent ?? ""), null, { timeout: 30000 });
  await shot(gm, "yd16-star-drive");
  await voy.locator("[data-cancel]").click();
  await gm.waitForFunction(() => document.querySelector("[data-ship-between]")?.getAttribute("data-ship-between") === "adrift", null, { timeout: 30000 });
  assert.match(await voy.locator("[data-change-note]").innerText(), /drops out of faster than light where it is/);
  assert.match(await voy.locator("[data-ship-speed]").innerText(), /Quickstep is at rest between the stars/);
  await shot(gm, "yd16-dropped-out");

  await crossWith("far_trader", "Annic");
  await voy.locator("[data-leg=jump]").first().waitFor({ timeout: 60000 });
  await voy.locator("[data-next]").click();
  await voy.locator("[data-skip]").waitFor({ timeout: 30000 });
  await jumpClock(3, "day");
  await gm.waitForFunction(() => /cannot be stopped now/.test(document.querySelector("[data-cancel-row]")?.textContent ?? ""), null, { timeout: 30000 });
  assert.equal(await voy.locator("[data-ship-between]").count(), 0, "a jump has no place between its ends");
  await voy.locator("[data-cancel]").click();
  await voy.locator("[data-change-note]").waitFor({ timeout: 30000 });
  assert.match(await voy.locator("[data-change-note]").innerText(), /^Annic cannot be stopped now: it comes out where it was going/);
  assert.equal(await voy.locator("[data-skip]").count(), 1, "it is still on its way");
  await shot(gm, "yd16-jump-runs-on");

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("flight e2e: ok");
} finally {
  server.kill();
}
