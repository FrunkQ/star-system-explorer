// The flight computer and the place picker (TV15, TV20; ship flight design 8A and 8D) in a real browser, against the
// built shell (scripts/build-shell.sh first). Usage: node tests/ui/computer.e2e.mjs [--screens <dir>]. The Solar System
// with the Traveller pack; a far trader at Earth is the party's ship. Voyages opens on the system chart in pick mode;
// Mars is picked there; its places come with a verdict each, out-of-reach ones kept and dimmed; the courses come with
// real names, one line, the path and burns picture and the three dials; Fly this commits the chosen course through
// the kernel (commit_flight), Cancel shows the kernel's risk, and the GM's Move puts the ship on Mars, not flown.
import "./chart-first.mjs";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { go, pinClock } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const base = server.base;
// The shell scrolls inside its own panes, so the console is shot whole as well as the screen.
const shot = async (page, n) => {
  if (!screens) return;
  mkdirSync(screens, { recursive: true });
  await page.screenshot({ path: `${screens}/${n}.png` });
  const vp = page.viewportSize();
  await page.setViewportSize({ width: vp.width, height: 3600 });
  await page.waitForTimeout(300);
  await page.locator(".insys").screenshot({ path: `${screens}/${n}-console.png` });
  await page.setViewportSize(vp);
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
  const ins = gm.locator(".insys");
  // The picture is the system chart in pick mode.
  await ins.locator("[data-pick-map] .body[data-address]").first().waitFor({ timeout: 60000 });
  const earth = await ins.locator('[data-pick-map] .body[aria-label^="Earth"]').first().getAttribute("data-address");
  const mars = await ins.locator('[data-pick-map] .body[aria-label^="Mars"]').first().getAttribute("data-address");
  await go(gm, "constructs");
  const desk = gm.locator("[role=region][aria-label='Ships and stations']");
  await desk.locator("[data-add-here]").click();
  await desk.locator("[data-under]").selectOption(earth);
  await desk.locator("[data-template='far_trader']").click();
  await desk.locator("[data-name]").fill("Beowulf");
  await desk.locator("[data-add]").click();
  const row = desk.locator("[data-construct]", { hasText: "Beowulf" });
  await row.waitFor({ timeout: 15000 });
  if ((await row.getAttribute("aria-pressed")) !== "true") await row.click();
  await desk.locator("[data-party-ship]").click();
  await desk.locator("[data-party]").first().waitFor();

  // Mars, picked on the map: the destination, not the selection.
  await go(gm, "voyages");
  await gm.waitForFunction(() => (document.querySelector(".insys [data-ship]")?.value ?? "") === "party", null, { timeout: 15000 });
  await ins.locator(`[data-pick-map] .body[data-address='${mars}']`).dispatchEvent("pointerdown");
  await gm.waitForFunction((m) => document.querySelector(".insys [data-pick-map]")?.getAttribute("data-pick-map") === m, mars, { timeout: 10000 });

  // Its places, each with a verdict: orbits, five L-points, the ground; nothing is dropped for being out of reach.
  await ins.locator(`[data-places='${mars}'] li`).first().waitFor({ timeout: 60000 });
  const kinds = await ins.locator("[data-places] li").evaluateAll((ls) => ls.map((l) => l.getAttribute("data-place-kind")));
  for (const k of ["low_orbit", "sync_orbit", "high_orbit", "ground", "l_point", "point"]) assert.ok(kinds.includes(k), `a ${k} place: ${kinds.join(",")}`);
  assert.equal(kinds.filter((k) => k === "l_point").length, 5);
  const verdicts = await ins.locator("[data-places] [data-can]").evaluateAll((v) => v.map((e) => e.getAttribute("data-can")));
  assert.ok(verdicts.every((v) => ["yes", "cost", "no"].includes(v)), verdicts.join(","));
  await shot(gm, "tv20-places");

  // The courses: named, with real names, and the picture on every offered row.
  const fc = ins.locator("[data-flight-computer]");
  await fc.locator("[data-course]").first().waitFor({ timeout: 90000 });
  const offered = fc.locator("[data-course][data-offered='true']");
  assert.ok((await offered.count()) >= 1, "at least one course offered");
  assert.ok((await fc.locator("[data-real-name]").count()) === (await fc.locator("[data-course]").count()), "every row its real name");
  assert.equal(await offered.locator("[data-course-picture]").count(), await offered.count(), "a picture on every offered row");
  const box = await offered.first().locator("[data-course-picture] svg.path").boundingBox();
  assert.ok(box && box.width >= 100, `the path picture is never a thumbnail: ${box?.width}`);
  assert.match(await fc.locator("[data-recommended]").innerText(), /\w/);
  await fc.locator("[data-push]").waitFor();
  // The place list words its places from the course the computer recommends for the same dials.
  const rec = await fc.locator("[data-recommended]").getAttribute("data-recommended");
  const recReal = rec ? await fc.locator(`[data-course='${rec}'] [data-real-name]`).innerText() : "";
  if (recReal) await gm.waitForFunction((r) => (document.querySelector(".insys [data-places] [data-place-kind='low_orbit'] .words")?.textContent ?? "").includes(r), recReal, { timeout: 60000 });
  await shot(gm, "tv15-courses");

  // The aim: Land changes what is charted.
  await fc.locator("[data-aim='land']").click();
  await gm.waitForFunction(() => document.querySelector(".insys [data-aim='land']")?.getAttribute("aria-pressed") === "true");
  await fc.locator("[data-aim='hold']").click();
  await gm.waitForFunction(() => document.querySelector(".insys [data-flight-computer]")?.getAttribute("data-asking") === "false", null, { timeout: 60000 });

  // Fly this: committed through the kernel; the panel shows the flight and the kernel's Cancel risk.
  const fly = fc.locator("[data-fly-this]").first();
  const family = await fly.getAttribute("data-fly-this");
  await fly.click();
  await gm.waitForFunction(() => document.querySelector(".insys [data-flight]") || document.querySelector(".insys [data-fly-note]"), null, { timeout: 60000 }).catch(async (e) => {
    console.log((await ins.locator("[data-voyage-ledger]").innerText()).slice(0, 3000), errors);
    throw e;
  });
  if (await ins.locator("[data-fly-note]").count()) throw new Error(`Fly this: ${await ins.locator("[data-fly-note]").innerText()}`);
  assert.match(await ins.locator("[data-flight]").getAttribute("data-flight"), /^flight:/);
  await ins.locator("[data-cancel-row] [data-risk]").waitFor({ timeout: 30000 });
  await gm.waitForFunction(() => /Cancel now: \w/.test(document.querySelector(".insys [data-cancel-does]")?.textContent ?? ""), null, { timeout: 30000 });
  console.log(`flew ${family}; cancel: ${await ins.locator("[data-cancel-does]").innerText()}`);
  await shot(gm, "tv15-flying");

  // The GM puts it back, then moves the ship to Mars's ground: not flown, and said so.
  await ins.locator("[data-put-back]").click();
  await ins.locator("[data-change-note]").waitFor({ timeout: 15000 });
  assert.match(await ins.locator("[data-change-note]").innerText(), /^Put back: Beowulf is at Earth/);
  await ins.locator(`[data-pick-map] .body[data-address='${mars}']`).dispatchEvent("pointerdown");
  await ins.locator("[data-places] [data-move^='ground']").waitFor({ timeout: 60000 });
  await ins.locator("[data-places] [data-move^='ground']").click();
  await gm.waitForFunction(() => /^Moved by the GM \(not flown\): Beowulf is at/.test(document.querySelector(".insys [data-change-note]")?.textContent ?? ""), null, { timeout: 15000 });
  await shot(gm, "tv20-moved");

  // HP1: standing there, it can hop to another place on the same ground, and the app says how far and with how much fuel.
  const hop = ins.locator("[data-hop]");
  await hop.locator("[data-hop-reach]").waitFor({ timeout: 90000 });
  assert.match(await hop.locator("[data-hop-reach]").innerText(), /\d/);
  await hop.locator("[data-hop-to]").selectOption("spot");
  await hop.locator("[data-hop-lat]").fill("5");
  await hop.locator("[data-hop-lon]").fill("5");
  await hop.locator("[data-hop-lon]").press("Tab");
  await hop.locator("[data-hop-verdict]").waitFor({ timeout: 90000 });
  // HP3: drawn from the side with its burns, whether it gets back, and what each way takes from the tanks.
  await hop.locator("[data-hop-back]").waitFor({ timeout: 90000 });
  assert.ok((await hop.locator("[data-hop-picture='there'] [data-span='burn']").count()) >= 2, "burns to leave and to stop");
  await hop.locator("[data-hop-picture='back']").waitFor();
  assert.match(await hop.locator("[data-hop-fuel]").innerText(), /Burned going: .* t/);
  console.log(`hop: ${await hop.innerText()}`);
  await shot(gm, "hp1-hop");
  if (screens) await hop.screenshot({ path: `${screens}/hp1-hop-panel.png` });
  await hop.locator("[data-hop-fly]").click();
  await ins.locator("[data-flight]").waitFor({ timeout: 30000 });
  assert.match(await ins.locator("[data-flight]").innerText(), /Hopping to another place on Mars: lands in \d+ min\./);
  await shot(gm, "hp1-hopping");
  await ins.locator("[data-put-back]").click();
  await hop.locator("[data-hop-reach-back]").waitFor({ timeout: 90000 });
  assert.match(await hop.locator("[data-hop-reach]").innerText(), /get back/);
  // Another load for each way, and both trips on the calendar at once.
  await hop.locator("[data-hop-cargo]").fill("20");
  await hop.locator("[data-hop-cargo-back]").fill("5");
  await hop.locator("[data-hop-to]").selectOption("spot");
  await hop.locator("[data-hop-here]").waitFor({ timeout: 90000 });
  await hop.locator("[data-hop-lat]").fill("5");
  await hop.locator("[data-hop-lon]").fill("5");
  const asked = performance.now();
  await hop.locator("[data-hop-fly-back]").waitFor({ timeout: 90000 });
  console.log(`there and back worked out in ${((performance.now() - asked) / 1000).toFixed(1)} s`);
  if (screens) await hop.screenshot({ path: `${screens}/hp3-panel.png` });
  await hop.locator("[data-hop-stay]").fill("2");
  await hop.locator("[data-hop-fly-back]").click();
  await ins.locator("[data-flight]").waitFor({ timeout: 30000 });
  console.log(`there and back: ${await ins.locator("[data-flight]").innerText()}`);
  assert.match(await ins.locator("[data-flight]").innerText(), /Hopping to another place on Mars: lands in \d+ min\./);
  await shot(gm, "hp3-there-and-back");
  await ins.locator("[data-put-back]").click();
  await hop.locator("[data-hop-reach]").waitFor({ timeout: 90000 });

  // The same picker chooses the next stop of an itinerary: Mars, then on to Ceres, picked on the map.
  const ceres = await ins.locator('[data-pick-map] .body[aria-label^="Ceres"]').first().getAttribute("data-address");
  await ins.locator(`[data-pick-map] .body[data-address='${earth}']`).dispatchEvent("pointerdown");
  await ins.locator(`[data-pick-map] .body[data-address='${mars}']`).dispatchEvent("pointerdown");
  await ins.locator("[data-add-stop]").waitFor({ timeout: 90000 });
  await ins.locator("[data-add-stop]").click();
  await ins.locator("[data-place-chooser='stop']").waitFor();
  await ins.locator(`[data-pick-map] .body[data-address='${ceres}']`).dispatchEvent("pointerdown");
  await ins.locator(`[data-stop='${ceres}']`).waitFor({ timeout: 5000 });
  await ins.locator(`[data-stop='${ceres}'] .x`).click();

  // And, for the GM, where to put any construct at once ("teleport"): Beowulf into low orbit round Jupiter.
  const jupiter = await ins.locator('[data-pick-map] .body[aria-label^="Jupiter"]').first().getAttribute("data-address");
  await ins.locator("[data-move-mode]").click();
  await ins.locator("[data-place-chooser='move']").waitFor();
  assert.equal(await ins.locator("[data-move-who] option:checked").innerText(), "Beowulf");
  await ins.locator(`[data-pick-map] .body[data-address='${jupiter}']`).dispatchEvent("pointerdown");
  await ins.locator(`[data-places='${jupiter}'] [data-move^='low_orbit']`).waitFor({ timeout: 60000 });
  assert.match(await ins.locator(`[data-places='${jupiter}'] [data-move^='low_orbit']`).innerText(), /^Move Beowulf here$/);
  await shot(gm, "tv20-teleport");
  await ins.locator(`[data-places='${jupiter}'] [data-move^='low_orbit']`).click();
  await gm.waitForFunction(() => /^Moved by the GM \(not flown\): Beowulf is at Low orbit/.test(document.querySelector(".insys [data-change-note]")?.textContent ?? ""), null, { timeout: 15000 });

  // On a phone the course pictures stack under each name.
  await gm.setViewportSize({ width: 390, height: 844 });
  await go(gm, "constructs");
  await go(gm, "voyages");
  await ins.locator(`[data-pick-map] .body[data-address='${earth}']`).first().waitFor({ timeout: 30000 });
  await ins.locator(`[data-pick-map] .body[data-address='${earth}']`).dispatchEvent("pointerdown");
  await fc.locator("[data-course][data-offered='true'] [data-course-picture]").first().waitFor({ timeout: 90000 });
  const pic = await fc.locator("[data-course][data-offered='true'] [data-course-picture]").first().boundingBox();
  assert.ok(pic && pic.width <= 390, `fits the phone: ${pic?.width}`);
  await shot(gm, "tv15-phone");

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("computer e2e: ok");
} finally {
  server.kill();
}
