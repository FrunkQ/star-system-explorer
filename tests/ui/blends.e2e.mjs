// The Workshop's Sensors maker (camera bar CB3; Alex 11 Dec 2026: the five blends are "the built-in composite views,
// but additional ones could be created"), in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/blends.e2e.mjs [--screens <dir>]
// The sensor panel lists the built-in blends; "Make a new blend" opens the Workshop's Sensors screen on a copy of the
// sensor in use; the maker names it, changes a layer and keeps it; it is then on the view, in the panel's blends beside
// the built-ins, and has Edit. The choice carries the blend whole, so it is still drawn after the blend is deleted from
// where it is kept and the page reloads (as a postcard reopens anywhere). A phone keeps two bands and says why. The
// tick list that made one unnamed mix is gone. Choosing writes nothing to the universe.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { cameraBox, go, view } from "./nav.mjs";
import { chromium, devices, cli, collectErrors, serve, shooter } from "./harness.mjs";
import { trueOnly } from "./true.mjs";

trueOnly();

const { screens } = cli();
const server = await serve();
const root = server.base;
const shot = shooter(screens, { settle: 600 });
const ready = (page) => page.waitForFunction(() => document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash"), null, { timeout: 30000 });

try {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const gm = await ctx.newPage();
  collectErrors(gm, errors);
  await gm.goto(root + "#chart");
  await ready(gm);
  const hash0 = await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash");

  // True: the sensor panel lists the five built-in blends, and no tick list.
  await view(gm, "View style", "True");
  let box = await cameraBox(gm, "sensor");
  const builtIn = await box.locator("[data-blend][data-blend-origin='shipped']").evaluateAll((b) => b.map((x) => x.getAttribute("data-blend")));
  assert.deepEqual(builtIn, ["sho", "hoo", "observatory", "hot-and-cold", "radio-over-visible"]);
  assert.equal(await box.locator("[data-tick], [data-preset]").count(), 0, "the tick list is gone");
  assert.equal(await box.locator("[data-blend-edit]").count(), 0, "no Edit on a built-in");
  await box.locator("[data-blend='hot-and-cold']").click();
  await gm.waitForFunction(() => document.querySelector("[data-camera-bar]")?.getAttribute("data-sensor") === "hot-and-cold");
  await shot(gm, "blends-1-panel-built-in");

  // Make a new blend: the Workshop's Sensors screen opens on a copy of Hot and cold.
  box = await cameraBox(gm, "sensor");
  await box.locator("[data-blend-make]").click();
  const maker = gm.locator("[data-blend-maker]");
  await maker.waitFor({ timeout: 20000 });
  assert.equal(await maker.getAttribute("data-blend-fresh"), "yes");
  assert.equal(await maker.locator("[data-blend-name]").inputValue(), "Hot and cold (mine)");
  assert.equal(await maker.locator("[data-blend-layer]").count(), 2);
  assert.equal(await maker.locator("[data-spectrum-take]").count(), 2, "the live spectrum shows each layer");

  // Name it, add a layer (Visible), make that layer an emission line, and keep it on the view.
  await maker.locator("[data-blend-name]").fill("Test glow");
  assert.equal(await maker.getAttribute("data-blend-id"), "blend-test-glow", "the id follows the name until kept");
  await maker.locator("[data-blend-add]").click();
  assert.equal(await maker.locator("[data-blend-layer]").count(), 3);
  await maker.locator("[data-blend-layer='2'] [data-blend-kind]").selectOption("line");
  await maker.locator("[data-blend-layer='2'] [data-blend-source]").selectOption("ha");
  assert.match(await maker.locator("[data-blend-layer='2'] [data-blend-label]").inputValue(), /H-alpha/);
  assert.equal(await maker.locator("[data-blend-problems]").count(), 0);
  // Empty name: refused in words, Keep is off.
  await maker.locator("[data-blend-name]").fill("");
  await maker.locator("[data-blend-problems]").waitFor();
  assert.ok(await maker.locator("[data-blend-look]").isDisabled());
  await maker.locator("[data-blend-name]").fill("Test glow");
  await shot(gm, "blends-2-maker");
  console.log("blends: maker made");
  await maker.locator("[data-blend-look]").click();
  await gm.locator("[data-blends-said]").filter({ hasText: "Kept Test glow, and on the view." }).waitFor();
  assert.equal(await gm.locator("[data-blend-mine='blend-test-glow']").count(), 1, "listed under your blends");
  assert.equal(await gm.locator("[data-blend-maker]").getAttribute("data-blend-fresh"), "no", "kept: now an edit");

  console.log("blends: kept");
  // Back on the chart: the view is in the blend, it is in the panel beside the built-ins, with Edit.
  await gm.goto(root + "#chart");
  await ready(gm);
  await gm.waitForFunction(() => document.querySelector("[data-camera-bar]")?.getAttribute("data-sensor") === "blend-test-glow", null, { timeout: 20000 });
  box = await cameraBox(gm, "sensor");
  const mine = box.locator("[data-blend='blend-test-glow']");
  assert.equal(await mine.getAttribute("data-blend-origin"), "mine");
  assert.equal(await mine.getAttribute("aria-pressed"), "true");
  assert.equal(await box.locator("[data-sensor-name]").innerText(), "Test glow");
  assert.equal(await box.locator("[data-spectrum-take]").count(), 3);
  assert.equal(await box.locator("[data-blend-edit]").count(), 1);
  await shot(gm, "blends-3-panel-yours");
  console.log("blends: in the panel");

  // Edit opens it in the maker as an edit.
  await box.locator("[data-blend-edit]").click();
  await gm.locator("[data-blend-maker][data-blend-fresh='no'][data-blend-id='blend-test-glow']").waitFor({ timeout: 20000 });

  // The choice carries it whole, as a postcard does: the view choice this device keeps, opened on another device that
  // has never had the blend, still draws it.
  const kept = await gm.evaluate(() => ({ view: localStorage.getItem("sse4.view"), lens: localStorage.getItem("sse4.lens.system") }));
  assert.match(kept.lens, /"blend":\{"id":"blend-test-glow"/, "the level's kept lens carries the record");
  const other = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await other.addInitScript((k) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("sse4.view", k.view);
      localStorage.setItem("sse4.lens.system", k.lens);
      sessionStorage.setItem("seeded", "1");
    }
  }, kept);
  const o = await other.newPage();
  collectErrors(o, errors);
  await o.goto(root + "#chart");
  await ready(o);
  await o.waitForFunction(() => document.querySelector("[data-camera-bar]")?.getAttribute("data-sensor") === "blend-test-glow", null, { timeout: 20000 });
  box = await cameraBox(o, "sensor");
  assert.equal(await box.locator("[data-sensor-name]").innerText(), "Test glow", "carried by the choice, on a device that never had it");
  assert.equal(await box.locator("[data-blend='blend-test-glow']").getAttribute("data-blend-origin"), "card");
  assert.equal(await box.locator("[data-blend-edit]").count(), 1, "a carried blend can be taken in and edited");
  // A built-in again drops it.
  await box.locator("[data-blend='observatory']").click();
  await o.waitForFunction(() => document.querySelector("[data-camera-bar]")?.getAttribute("data-sensor") === "observatory");
  assert.equal(await o.locator("[data-blend='blend-test-glow']").count(), 0, "dropped from the list once another lens is chosen");
  await other.close();

  // Delete: gone from your blends, and the view goes back to the eye.
  await go(gm, "blends");
  await gm.locator("[data-blend-mine='blend-test-glow']").click();
  await gm.locator("[data-blend-delete]").click();
  await gm.locator("[data-blends-said]").filter({ hasText: "Test glow is deleted" }).waitFor();
  assert.equal(await gm.locator("[data-blend-mine]").count(), 0);

  assert.equal(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), hash0, "a blend never changes the universe");
  assert.deepEqual(errors, [], `page errors: ${errors.join("\n")}`);

  // A phone: the maker says a phone draws two bands at once when a blend lays more.
  const phone = await browser.newContext({ ...devices["iPhone 13"] });
  const p = await phone.newPage();
  const perr = [];
  collectErrors(p, perr);
  await p.goto(root + "#chart");
  await ready(p);
  await p.waitForFunction(() => typeof globalThis.sse?.drive === "function", null, { timeout: 20000 });
  // Reaching the start through the door (never the press under test): the maker on a copy of Observatory.
  await p.evaluate(() => globalThis.sse.drive("blend", { from: "observatory" }));
  const pm = p.locator("[data-blend-maker]");
  await pm.waitFor({ timeout: 20000 });
  assert.equal(await pm.locator("[data-blend-layer]").count(), 4);
  assert.match(await pm.locator("[data-blend-notes]").innerText(), /A phone draws 2 bands at once/);
  await shot(p, "blends-4-phone-maker");
  assert.deepEqual(perr, [], `phone page errors: ${perr.join("\n")}`);

  await browser.close();
  console.log("blends: ok");
} finally {
  server.kill();
}
