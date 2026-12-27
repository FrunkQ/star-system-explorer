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
import { cameraBox, go, pinClock, orbitsInALine, view } from "./nav.mjs";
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
  // VP1: adrift, the computer charts from the drift itself, and a coasting course from there is flown like any other.
  await ins.locator("[data-adrift]").waitFor({ timeout: 15000 });
  const course = ins.locator('[data-fly-this^="cheapest"]').first();
  await ins.locator("[data-fly-this]").first().waitFor({ timeout: 60000 });
  console.log("from the drift:", await ins.locator("[data-course]").evaluateAll((r) => r.map((e) => `${e.dataset.course}:${e.dataset.offered}`).join(" ")));
  await shot(gm, "vp1-adrift-courses");
  await course.click();
  await ins.locator("[data-flight]").waitFor({ timeout: 30000 });
  assert.equal(await ins.locator("[data-fly-note]").count(), 0);
  assert.match(await ins.locator("[data-flight-words]").innerText(), /^(Drifting until its burn: leaves for Mars|Leaving its drift now for Mars|On its way to Mars)/);
  await shot(gm, "vp1-flown-from-drift");
  await drive(gm, "desk", { desk: "build" });

  // And a flight flown to the end: Skip to arrival is a jump of the campaign's clock; fuel comes off at the arrival.
  await go(gm, "constructs");
  await row.click();
  await desk.locator("[data-party-ship]").click(); // no longer the party's ship
  await desk.locator("[data-party-ship]").click(); // the party's ship again, at Earth
  await go(gm, "voyages");
  await orbitsInALine(gm);
  await gm.waitForFunction(() => (document.querySelector(".insys [data-ship]")?.value ?? "") === "party", null, { timeout: 15000 });
  await ins.locator(`[data-place='${mars}']`).dispatchEvent("click");
  await gm.waitForFunction((m) => document.querySelector(".insys")?.getAttribute("data-voyage")?.endsWith(`>${m}`), mars, { timeout: 60000 });
  await ins.locator("[data-next]").click();
  await ins.locator("[data-flight]").waitFor({ timeout: 30000 });
  await ins.locator("[data-skip]").click();
  await ins.locator("[data-land-here]").waitFor({ timeout: 30000 });
  assert.match(await ins.locator("[data-arrived]").innerText(), /Beowulf is at Mars/);
  assert.equal(await ins.getAttribute("data-flight-stage"), "arrived", "the campaign's clock carried it there");
  await ins.locator("[data-drawn]").waitFor({ timeout: 30000 });
  assert.match(await ins.locator("[data-drawn]").innerText(), /^Tanks now: /);
  await shot(gm, "tv10-arrived");

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("flight e2e: ok");
} finally {
  server.kill();
}
