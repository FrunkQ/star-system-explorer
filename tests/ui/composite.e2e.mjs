// Composite (exotic objects design 6A, XO17; Alex 24 Nov: "the composite view should be everywhere!"), in a real
// browser against the built shell (scripts/build-shell.sh first). Usage: node tests/ui/composite.e2e.mjs [--screens <dir>]
// Composite is the band switch's last entry. Pressing it shows the Observatory blend at once; the legend lists every
// layer. In 3D and True the system and the galaxy are drawn once per band and laid into one picture. A blend from the
// sensor panel's Blends sets the layers (the tick list gave way to the Workshop's Sensors maker, CB3:
// tests/ui/blends.e2e.mjs). The flat chart has no sensor. On a phone at most two bands are laid. Choosing writes nothing.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { cameraBox, go } from "./nav.mjs";
import { chromium, devices, cli, collectErrors, serve, shooter } from "./harness.mjs";
import { trueOnly } from "./true.mjs";

trueOnly();

const { screens } = cli();
const server = await serve();
const root = server.base;
const shot = shooter(screens, { settle: 600 });
const ready = (page) => page.waitForFunction(() => document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash"), null, { timeout: 20000 });

try {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const gm = await ctx.newPage();
  collectErrors(gm, errors);
  await gm.goto(root + "#chart");
  await ready(gm);
  const hash0 = await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash");
  const vc = gm.locator(".viewbar [data-view-controls]");
  // The Lens is in the camera bar's sensor panel (CB1).
  const box = gm.locator("[data-sensor-box]");
  const openFold = () => cameraBox(gm, "sensor");
  const band = box.getByRole("group", { name: "Lens", exact: true });

  // The flat chart: no sensor, so no Composite (the Lens is True's alone, Alex 1 Dec 2026; a chart's bar is its shutter).
  await gm.locator("[data-camera-bar]").first().waitFor();
  assert.equal(await gm.locator("[data-sensor-open]").count(), 0, "the chart has no sensor");
  assert.equal(await band.count(), 0, "the chart has no Lens");

  // True: Composite is the Lens's last entry; one press shows the Observatory mix and its tick list.
  await vc.getByRole("group", { name: "View style" }).getByRole("button", { name: "True" }).click();
  await openFold();
  assert.equal(await band.getByRole("button", { name: "Composite" }).count(), 1, "Composite is the Lens's last entry");
  await band.getByRole("button", { name: "Composite" }).click();
  await gm.waitForSelector("[data-composite-stack]");
  assert.equal(await vc.getAttribute("data-band"), "composite");
  assert.equal(await gm.locator("[data-composite-stack]").getAttribute("data-layers"), "visible xray infrared radio", "Visible at the bottom, then the mix");
  assert.equal(await gm.locator("[data-composite-stack] .layer").count(), 4);
  assert.match(await vc.locator("[data-composite-legend]").innerText(), /^Composite: X-ray violet · Visible actual · Infrared red · Radio orange/);
  assert.equal(await vc.locator("[data-composite-legend]").getAttribute("data-mapped"), "yes");
  await shot(gm, "composite-1-system-true-observatory");

  // A blend sets the layers.
  await box.locator('[data-blend="hot-and-cold"]').click();
  await gm.waitForFunction(() => document.querySelector("[data-composite-stack]")?.getAttribute("data-layers") === "xray infrared");
  // True draws it dark, as a picture.
  await gm.waitForSelector("[data-composite-stack].dark");
  await shot(gm, "composite-2-system-true-hot-and-cold");

  // The choice is kept on the device and comes back.
  await gm.reload();
  await ready(gm);
  await gm.waitForSelector("[data-composite-stack]");
  assert.equal(await gm.locator("[data-composite-stack]").getAttribute("data-layers"), "xray infrared");

  // The galaxy, in True: each level keeps its own lens (Alex, 22 Dec 2026), so it opens on its own, one picture of it,
  // and a blend chosen there is drawn there.
  await go(gm, "galaxy");
  await gm.waitForSelector("[data-galaxy-3d]", { timeout: 20000 });
  await gm.waitForFunction(() => document.querySelector("[data-camera-bar]")?.getAttribute("data-sensor") === "telescope", null, { timeout: 20000 });
  assert.equal(await gm.locator("[data-composite-stack]").count(), 0, "the system's blend stays at the system");
  await openFold();
  await box.locator('[data-blend="hot-and-cold"]').click();
  await gm.waitForSelector("[data-composite-stack]", { timeout: 20000 });
  assert.equal(await gm.locator("[data-composite-stack] [data-galaxy-3d]").count(), 2, "the galaxy drawn once per band");
  await shot(gm, "composite-3-galaxy-true");

  // Back to one band: the stack goes.
  await gm.goto(root + "#chart");
  await ready(gm);
  await openFold();
  await band.getByRole("button", { name: "Visible", exact: true }).click();
  await gm.locator("[data-composite-stack]").waitFor({ state: "detached" }).catch(async (e) => {
    // Said if it fails (red twice on CI, 9 Dec 2026, never here): what the switch says, what the device keeps, where the
    // page is, so the next red tells whether the press was lost or the lens was put back after it.
    const said = await gm.evaluate(() => ({
      hash: location.hash,
      band: document.querySelector(".viewbar [data-view-controls]")?.getAttribute("data-band"),
      pressed: [...document.querySelectorAll("[data-sensor-box] [role=group][aria-label=Lens] [aria-pressed=true]")].map((b) => b.textContent?.trim()),
      kept: Object.fromEntries(Object.keys(localStorage).filter((k) => /lens|view/.test(k)).map((k) => [k, localStorage.getItem(k)?.slice(0, 160)])),
      galaxy: !!document.querySelector("[data-galaxy-3d]"),
    }));
    throw new Error(`${e.message}\n${JSON.stringify(said)}`);
  });

  // A phone lays at most two bands (the Sensors maker says why, tests/ui/blends.e2e.mjs).
  const phone = await browser.newContext({ ...devices["Pixel 7"] });
  const p = await phone.newPage();
  collectErrors(p, errors);
  await p.goto(root + "#chart");
  await ready(p);
  const pvc = p.locator(".viewbar [data-view-controls]");
  await pvc.getByRole("group", { name: "View style" }).getByRole("button", { name: "True" }).click();
  const pbox = await cameraBox(p, "sensor");
  await pbox.getByRole("group", { name: "Lens", exact: true }).getByRole("button", { name: "Composite" }).click();
  await p.waitForSelector("[data-composite-stack]");
  assert.equal((await p.locator("[data-composite-stack]").getAttribute("data-layers")).split(" ").length, 2);
  await shot(p, "composite-4-phone");
  await phone.close();

  assert.equal(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), hash0, "choosing writes nothing");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("composite e2e: ok");
} finally {
  server.kill();
}
