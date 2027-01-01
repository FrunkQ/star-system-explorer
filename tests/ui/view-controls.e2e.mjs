// The standard view controls (interface style rule 12), in a real browser against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/view-controls.e2e.mjs [--screens <dir>]
// Every diagram shows the same two switches at the top of the stage: View style (Chart 2D or 3D, True, Wireframe) and Seen
// from (Above, Tilted, Edge-on, Free). What a view cannot do stays listed, disabled, with its reason. On the system
// chart, Tilted turns the flat chart into 3D; dragging switches to Free and the hint says how Free is worked; the
// choice is kept on the device. The galaxy chart and Galaxies nearby follow it on the frame's chips; Halo cells, a
// flat page, shows Chart seen from above with the rest disabled.
// On a phone the controls sit over the chart with nothing off the side. Choosing writes nothing.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more, view } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, shooter } from "./harness.mjs";
import { TRUE } from "./true.mjs";

const { screens } = cli();
const server = await serve();
const root = server.base;
const shot = shooter(screens, { settle: 400 });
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
  // The system sits in the one frame (UF7): the controls are chips under the picture, each opening its options.
  const chips = gm.locator("[data-frame-chips]");
  const tray = async (part) => {
    await chips.locator(`[data-frame-chip="${part}"]`).click();
    const g = gm.locator("[data-chip-tray]").getByRole("group", { name: part, exact: true });
    await g.waitFor();
    return g;
  };
  const shut = () => gm.keyboard.press("Escape");
    assert.deepEqual(await (await tray("View style")).locator("button").allInnerTexts(), ["Chart 2D", "True", "Wireframe"]);
  await shut();
  assert.deepEqual(await (await tray("Seen from")).locator("button").allInnerTexts(), ["Above", "Tilted", "Edge-on", "Free"]);
  await shut();
  assert.equal(await chips.getAttribute("data-style"), "chart");
  assert.equal(await chips.getAttribute("data-seen"), "above", "the flat chart is seen from above");
  // True is drawn on the system chart (V10a), and Wireframe (WF2) through the shared Wireframe looks.
  assert.ok(!(await (await tray("View style")).getByRole("button", { name: "True" }).isDisabled()));
  // WF1 (megastructures design 13): the first press shows Wireframe in the device's look; each press after moves to
  // the next look (Lines, Vector, Flat, Flat lit, round to Lines), and the button says which.
  const wf = gm.locator("[data-chip-tray]").getByRole("group", { name: "View style", exact: true }).locator("button").nth(2);
  const wireframe = async () => {
    if (!(await wf.isVisible())) await tray("View style");
    return wf;
  };
  assert.ok(!(await wf.isDisabled()));
  await wf.click();
  await gm.locator(".s3d").waitFor();
  assert.equal(await chips.getAttribute("data-style"), "wireframe");
  const looks = [await chips.getAttribute("data-wire")];
  for (let i = 0; i < 4; i++) {
    await (await wireframe()).click();
    await gm.waitForFunction((was) => document.querySelector("[data-frame-chips]")?.getAttribute("data-wire") !== was, looks.at(-1));
    looks.push(await chips.getAttribute("data-wire"));
    await shot(gm, `wf-system-${looks.at(-1)}`);
  }
  assert.deepEqual(looks, ["lines", "vector", "flat", "flat-lit", "lines"]);
  assert.equal(await (await wireframe()).innerText(), "Wireframe \u00b7 Lines");
  await shut();
  await view(gm, "View style", "Chart");
  await gm.waitForFunction(() => document.querySelector("[data-frame-chips]")?.getAttribute("data-style") === "chart");
  assert.equal(await (await wireframe()).innerText(), "Wireframe");
  await shut();
  // The camera bar (CB1; Alex 11 Dec 2026): on a chart it is the shutter, a postcard of the chart being the way back
  // to it, and the HUD list for what the chart draws over itself; the sensor and the dials are True's.
  const bar = gm.locator("[data-camera-bar]").first();
  assert.equal(await bar.getAttribute("data-camera-bar"), "chart");
  assert.equal(await bar.locator("[data-shutter-button]").count(), 1, "a chart keeps the shutter");
  assert.equal(await bar.locator("[data-sensor-open], [data-dial], [data-bar-more]").count(), 0, "and no camera");
  assert.equal(await chips.getByRole("group", { name: "Lens" }).count(), 0, "no Lens on the view controls");
  if (TRUE) {
    // True: Auto opens small, the shutter and a line of what it would take; More opens the dials and the sensor.
    await view(gm, "View style", "True");
    await gm.waitForFunction(() => document.querySelector("[data-camera-bar]")?.getAttribute("data-camera-bar") === "camera");
    assert.equal(await bar.getAttribute("data-bar-size"), "small");
    // What it would take is said in from the page's edge, never past it (31 Dec 2026: the page slid 30 px after it).
    const said = await bar.locator("[data-bar-shot]").boundingBox();
    assert.ok(said.x >= 0 && said.x + said.width <= 1440, `the shutter's line is on the page: ${said.x} to ${said.x + said.width}`);
    await bar.locator("[data-bar-more]").click();
    assert.equal(await bar.locator('[data-dial="shutter"]').count(), 1, "the shutter dial");
    assert.equal(await bar.locator('[data-dial="comp"]').count(), 1, "the compensation dial");
    assert.equal(await bar.locator("[data-sensor-open]").innerText().then((t) => /Visible/.test(t)), true, "the sensor reads Visible");
    await bar.locator("[data-sensor-open]").click();
    const band = gm.locator("[data-sensor-box]").getByRole("group", { name: "Lens" });
    assert.deepEqual((await band.locator("button").allInnerTexts()).slice(0, 5), ["Visible", "Infrared", "Ultraviolet", "X-ray", "Radio"]);
    assert.equal(await gm.locator("[data-spectrum] [data-spectrum-take]").count(), 1, "Visible's light laid on the spectrum");
    await shot(gm, "cb1-sensor-panel");
    await gm.keyboard.press("Escape");
    await band.waitFor({ state: "detached" });
    assert.equal(await bar.locator("[data-sensor-open]").evaluate((e) => e === document.activeElement), true, "Escape gives the keyboard back to the sensor");
    // In the one frame (UF7) the HUD is a chip under the picture, as at every level above; its list opens in the tray.
    assert.equal(await bar.locator("[data-bar-hud]").count(), 0, "one HUD control, not two");
    await tray("HUD");
    const hud = gm.locator("[data-chip-tray]");
    assert.equal(await hud.getByRole("group", { name: "HUD", exact: true }).count(), 1);
    assert.deepEqual((await hud.locator("[data-hud-element]").evaluateAll((x) => x.map((e) => e.dataset.hudElement))).slice(0, 3), ["names", "scale", "orbits"]);
    await shot(gm, "cb1-hud-box");
    await gm.keyboard.press("Escape");
    // The shutter keeps a postcard and the view stays in front (it no longer jumps to the wall).
    await bar.locator("[data-shutter-button]").click();
    assert.match(await gm.locator("[data-postcard-taken]").innerText(), /Postcard kept/);
    assert.equal(await gm.locator("main.stage").getAttribute("data-screen"), "system", "the shutter stays on the view");
    assert.notEqual(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), "", "the campaign is still open");
    await view(gm, "View style", "Chart");
  }
  await gm.waitForFunction(() => document.querySelector("[data-frame-chips]")?.getAttribute("data-style") === "chart");
  // The bar is one row on a wide screen.
  const rows = new Set(await chips.locator("[data-frame-chip]").evaluateAll((fs) => fs.map((f) => Math.round(f.getBoundingClientRect().bottom / 8))));
  assert.equal(rows.size, 1, "one row on a desktop");
  await shot(gm, "rule12-system-chart");

  // Chart pressed again turns it in 3D, and again lays it flat (Alex, 1 Jan 2027).
  await (await tray("View style")).getByRole("button", { name: "Chart 2D", exact: true }).click();
  await gm.locator(".s3d[data-seen='tilted']").waitFor();
  await (await tray("View style")).getByRole("button", { name: "Chart 3D", exact: true }).click();
  await gm.locator(".s3d").waitFor({ state: "detached" });
  // Tilted turns the flat chart into 3D; dragging switches to Free and the hint appears.
  await view(gm, "Seen from", "Tilted");
  await gm.locator(".s3d").waitFor();
  assert.equal(await chips.getAttribute("data-style"), "3d");
  assert.equal(await gm.locator(".s3d").getAttribute("data-seen"), "tilted");
  const box = await gm.locator(".s3d").boundingBox();
  // Away from the star and the bodies' buttons in the middle.
  await gm.mouse.move(box.x + 140, box.y + box.height - 160);
  await gm.mouse.down();
  await gm.mouse.move(box.x + 200, box.y + box.height - 130, { steps: 6 });
  await gm.mouse.up();
  await gm.waitForFunction(() => document.querySelector("[data-frame-chips]")?.getAttribute("data-seen") === "free");
  await shot(gm, "rule12-system-3d-free");
  await view(gm, "Seen from", "Edge-on");
  assert.equal(await gm.locator(".s3d").getAttribute("data-seen"), "edge");

  // Kept on this device: a fresh page opens in 3D, edge-on.
  const again = await ctx.newPage();
  collectErrors(again, errors, "again");
  await again.goto(root + "#chart");
  await ready(again);
  await again.locator(".s3d").waitFor();
  assert.equal(await again.locator("[data-frame-chips]").getAttribute("data-seen"), "edge");
  await again.close();

  // The galaxy chart (V9t) follows the same choice: 3D, edge-on, the disc turned. Above a system the controls are the one
  // frame's chips under the picture (UF1), each opening its options, with the same words and reasons.
  await go(gm, "galaxy");
  await gm.locator(".gal").waitFor({ timeout: 30000 });
  assert.equal(await gm.locator(".viewbar").count(), 0, "one set of controls, not two");
  assert.equal(await chips.getAttribute("data-style"), "3d");
  assert.equal(await chips.getAttribute("data-seen"), "edge");
  await gm.locator("[data-galaxy-3d][data-seen='edge']").waitFor({ timeout: 20000 });
  assert.deepEqual(await (await tray("View style")).locator("button").allInnerTexts(), ["Chart 3D", "True", "Wireframe"]);
  await gm.keyboard.press("Escape");
  assert.deepEqual(await (await tray("Seen from")).locator("button").allInnerTexts(), ["Above", "Tilted", "Edge-on", "Free"]);
  await gm.keyboard.press("Escape");
  await more(gm, /Night chart/);
  await shot(gm, "rule12-galaxy-night");
  // Galaxies nearby turns its chart in space (18.10), so it has no 3D of its own and keeps the way it is seen from.
  await go(gm, "cluster");
  await gm.waitForFunction(() => document.querySelector("[data-frame-chips]")?.getAttribute("data-style") === "chart", null, { timeout: 30000 });
  assert.equal(await chips.getAttribute("data-seen"), "edge");
  assert.deepEqual(await (await tray("View style")).locator("button").allInnerTexts(), ["Chart 3D", "True", "Wireframe"]);
  await gm.keyboard.press("Escape");
  // Its Halo cells page is flat: Chart from above, everything else listed and disabled with its reason, the choice untouched.
  await go(gm, "cells");
  const vc = gm.locator(".viewbar [data-view-controls]");
  const style = vc.getByRole("group", { name: "View style" });
  const seen = vc.getByRole("group", { name: "Seen from" });
  await vc.waitFor();
  await gm.waitForFunction(() => document.querySelector(".viewbar [data-view-controls]")?.getAttribute("data-style") === "chart", null, { timeout: 30000 });
  assert.equal(await vc.getAttribute("data-seen"), "above");
  const flat = style.getByRole("button", { name: "Chart 2D", exact: true });
  await flat.click();
  assert.equal(await vc.getAttribute("data-chart-face"), "flat", "a page with no 3D stays flat when Chart is pressed again");
  assert.match(await flat.getAttribute("title"), /No Chart 3D here/);
  assert.ok(await seen.getByRole("button", { name: "Free" }).isDisabled());
  assert.match(await seen.getByRole("button", { name: "Free" }).getAttribute("title"), /flat, seen from above/);
  // Back at the system, the 3D choice is still there.
  await gm.locator('nav.place [data-level-go="system"]').click();
  await gm.locator(".s3d").waitFor();
  await view(gm, "View style", "Chart");
  await gm.locator(".s3d").waitFor({ state: "detached" });

  // A screen that is not a diagram has no controls.
  await go(gm, "reference");
  assert.equal(await gm.locator(".viewbar").count(), 0);

  // Phone: under the picture, nothing off the side.
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
  collectErrors(phone, errors, "phone");
  await phone.goto(root + "#chart");
  await ready(phone);
  const pvc = phone.locator("[data-frame-chips]");
  assert.ok(await pvc.isVisible());
  const vbox = await pvc.boundingBox();
  const cbox = await phone.locator(".framed .picture").boundingBox();
  assert.ok(vbox.y >= cbox.y + cbox.height - 1 && vbox.y + vbox.height <= 844, "the controls sit under the picture, on the screen");
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `nothing runs off the side (${overflow}px)`);
  await shot(phone, "rule12-phone");

  assert.equal(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), hash0, "choosing writes nothing");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("view controls e2e: ok");
} finally {
  server.kill();
}
