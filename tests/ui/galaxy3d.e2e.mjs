// The galaxy in 3D and True (V9t), in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/galaxy3d.e2e.mjs [--screens <dir>]
// Open the galaxy chart; the view controls offer 3D and True. 3D turns the disc as a diagram; True draws it in light
// on the GPU tier, and every band says what it maps; Seen from Edge-on shows the disc's bend; HUD off leaves the
// picture alone. The Chart style still carries the scars and the edge-on strip. Nothing is written.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { view } from "./nav.mjs";
import { chromium, cli, collectErrors, drive, startAt, serve, shooter } from "./harness.mjs";
import { TRUE } from "./true.mjs";

const { screens } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens, { settle: 600 });

try {
  const browser = await chromium.launch();
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = collectErrors(gm);
  await startAt(gm, base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
  await drive(gm, "scale", { scale: "galaxy" }); // The start, through the page's door: the whole galaxy.
  await gm.waitForSelector(".gal [data-ring]", { timeout: 30000 });
  const hash0 = await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash");
  // The one frame (UF1): the view controls are chips under the picture; view() opens a chip and picks.
  const style = (name) => ({ click: () => view(gm, "View style", name) });
  const g3d = gm.locator("[data-galaxy-3d]");
  // 3D: the chart's disc turned.
  await style("3D").click();
  await g3d.waitFor({ timeout: 20000 });
  await gm.waitForFunction(() => document.querySelector("[data-galaxy-3d]")?.getAttribute("data-tier"), null, { timeout: 20000 });
  assert.equal(await g3d.getAttribute("data-look"), "3d");
  await shot(gm, "v9t-galaxy-3d");
  const tier = await g3d.getAttribute("data-tier");
  if (TRUE) {
    // True: the galaxy in light; each band says what it maps.
    await style("True").click();
    await gm.waitForFunction(() => document.querySelector("[data-galaxy-3d]")?.getAttribute("data-look") === "true");
    // The notes say what each band maps; they fold behind About this picture, and one press opens them (7 Dec 2026).
    assert.equal(await g3d.locator(".note").evaluate((n) => getComputedStyle(n).display), "none", "the notes start folded");
    const about = g3d.locator("[data-chart-notes-open]");
    await about.click();
    await gm.locator("[data-galaxy-band='visible']").waitFor({ timeout: 20000 });
    await shot(gm, "v9t-galaxy-true-visible");
    for (const [b, id] of [["Infrared", "infrared"], ["Ultraviolet", "ultraviolet"], ["X-ray", "xray"], ["Radio", "radio"]]) {
      await view(gm, "Lens", b);
      await gm.locator(`[data-galaxy-band='${id}']`).waitFor({ timeout: 20000 });
      await shot(gm, `v9t-galaxy-true-${id}`);
    }
    // Each level keeps its own lens (Alex, 22 Dec 2026): radio here is not radio at the system, and is still here on return.
    const sensor = (id) => gm.waitForFunction((want) => document.querySelector("[data-camera-bar]")?.getAttribute("data-sensor") === want, id, { timeout: 20000 });
    await sensor("radio");
    await drive(gm, "scale", { scale: "system" });
    await sensor("eye");
    await drive(gm, "scale", { scale: "galaxy" });
    await sensor("radio");
    await about.click();
    await gm.locator("[data-galaxy-band='radio']").waitFor({ timeout: 20000 });
    await view(gm, "Lens", "Visible");
    await sensor("telescope");
    await view(gm, "Seen from", "Edge-on");
    await gm.waitForFunction(() => document.querySelector("[data-galaxy-3d]")?.getAttribute("data-seen") === "edge");
    await shot(gm, "v9t-galaxy-true-edge");
    await view(gm, "Seen from", "Above");
    // Several exposures in one picture (UR3g): a camera mode, whose box lists each exposure and what it was for.
    const bar = gm.locator("[data-camera-bar]").first();
    if ((await bar.getAttribute("data-bar-size")) === "small") await bar.locator("[data-bar-more]").click();
    await bar.getByText("Multi-exposure", { exact: true }).click();
    await gm.waitForFunction(() => document.querySelector("[data-camera-bar]")?.getAttribute("data-camera") === "multi", null, { timeout: 20000 });
    await gm.locator("[data-galaxy-multi]").waitFor({ timeout: 20000 });
    await bar.locator("[data-exposures-open]").click();
    const rows = bar.locator("[data-exposure]");
    assert.equal(await rows.first().getAttribute("data-exposure"), "subject");
    assert.ok((await rows.count()) >= 2, "its companions have an exposure of their own");
    await shot(gm, "ur3g-galaxy-multi-exposure");
    // Everything is on to start; a press leaves one out, and it stays listed.
    assert.deepEqual([...new Set(await rows.evaluateAll((a) => a.map((r) => r.getAttribute("aria-checked"))))], ["true"]);
    const many = await rows.count();
    const far = await gm.locator("[data-galaxy-dist]").first().getAttribute("data-galaxy-dist");
    await rows.nth(1).click();
    assert.equal(await rows.nth(1).getAttribute("aria-checked"), "false");
    assert.equal(await rows.count(), many);
    await shot(gm, "ur3g-galaxy-one-exposure-off");
    assert.equal(await gm.locator("[data-galaxy-dist]").first().getAttribute("data-galaxy-dist"), far, "the camera stays where it is");
    await rows.nth(1).click();
    await gm.keyboard.press("Escape");
    assert.equal(await bar.locator("[data-exposures-box]").count(), 0);
    await bar.getByText("Auto", { exact: true }).click();
    await about.click();
    assert.equal(await g3d.locator(".note.open").count(), 0, "About this picture closes the notes");
    // Time played (GE3b; Alex, 23 Dec 2026: "we see then orbit and break up slowly"): its dwarfs and torn stars follow
    // every moment, at 100 million years a second to start, and at rest the galaxy's own picture is back.
    const pace = gm.locator("[data-run-pace]");
    await pace.waitFor({ timeout: 60000 });
    assert.equal(await pace.inputValue(), "0.1");
    const moment = () => g3d.first().getAttribute("data-moment").then(Number);
    // The next disc is laid behind the picture, never in front of it: time is seen to go on while the old one stays up.
    await gm.evaluate(() => {
      // The moments seen while one disc is laid, the most of any.
      window.__onWhileBehind = 0;
      let seen = new Set();
      const g = document.querySelector("[data-galaxy-3d]");
      new MutationObserver(() => {
        if (g.getAttribute("data-disc") !== "behind") return void (seen = new Set());
        seen.add(g.getAttribute("data-moment"));
        window.__onWhileBehind = Math.max(window.__onWhileBehind, seen.size);
      }).observe(g, { attributes: true });
    });
    await gm.locator("[data-run]").click();
    await gm.locator("[data-galaxy-3d][data-moment]").waitFor({ timeout: 20000 });
    const from = await moment();
    await gm.waitForFunction((t) => Number(document.querySelector("[data-galaxy-3d]")?.getAttribute("data-moment")) > t + 6e15, from, { timeout: 60000 });
    await shot(gm, "ge3b-galaxy-played");
    // Played on until a disc has been due: at the faster pace below, a quick machine has stopped before one is, and the
    // only disc laid is the one it stops at (30 Dec 2026).
    await gm.waitForFunction(() => window.__onWhileBehind > 2, null, { timeout: 60000 }).catch(() => {});
    assert.ok((await gm.evaluate(() => window.__onWhileBehind)) > 2, "time goes on while the next disc is laid");
    await pace.selectOption("2");
    await gm.waitForFunction((t) => Number(document.querySelector("[data-galaxy-3d]")?.getAttribute("data-moment")) > t + 2.5e16, from, { timeout: 60000 });
    await gm.locator("[data-run]").click();
    await gm.waitForFunction(() => !document.querySelector("[data-galaxy-3d]")?.hasAttribute("data-moment"), null, { timeout: 60000 });
    assert.equal(await g3d.first().getAttribute("data-disc"), "up", "at rest the disc is the date's own");
    await pace.selectOption("0.1");
  }
  // The HUD opens on, so things are labelled (Alex, 22 Dec 2026), and each level keeps its own.
  assert.deepEqual(await g3d.locator("[data-galaxy-name]").allTextContents(), ["Centre", "The Sun's distance out"]);
  await view(gm, "HUD", "Off");
  await gm.waitForFunction(() => document.querySelector("[data-galaxy-3d]")?.getAttribute("data-hud") === "off");
  assert.equal(await g3d.locator("[data-galaxy-name]").count(), 0, "Off takes the names away");
  await drive(gm, "scale", { scale: "system" });
  await gm.waitForFunction(() => document.querySelector("[data-frame-chips]")?.getAttribute("data-hud") === "on", null, { timeout: 20000 });
  await drive(gm, "scale", { scale: "galaxy" });
  await gm.waitForFunction(() => document.querySelector("[data-galaxy-3d]")?.getAttribute("data-hud") === "off", null, { timeout: 20000 });
  await shot(gm, `v9t-galaxy-${TRUE ? "true" : "3d"}-above-hud-off`);
  // Back to Chart: the diagram, its scars and edge-on strip as before.
  await style("Chart").click();
  await gm.locator(".gal [data-ring]").first().waitFor();
  assert.equal(await g3d.count(), 0);
  // What it tore apart (GE3b): dots over the disc, and whole from above and from the side; they follow the drawn chart.
  await gm.locator("[data-torn-figure]").waitFor({ state: "attached", timeout: 60000 });
  assert.ok((await gm.locator(".gal [data-torn] .dots").count()) > 0, "torn stars marked on the disc");
  assert.deepEqual(await gm.locator("[data-torn-side]").evaluateAll((a) => a.map((s) => [s.dataset.tornSide, s.querySelectorAll(".dots").length > 0])), [["above", true], ["side", true]]);
  // Another ring asks for the chart again; the galaxy is the same, so its torn stars stay where they are.
  await gm.evaluate(() => {
    window.tornGone = 0;
    const gal = document.querySelector(".gal");
    new MutationObserver(() => { if (!document.querySelector("[data-torn-figure]")) window.tornGone += 1; }).observe(gal, { childList: true, subtree: true });
  });
  const passes = gm.locator("[data-ring] .row", { hasText: "Close stellar passes" }).locator(".v");
  const before = await passes.textContent();
  await gm.locator("[data-ring-pick]").selectOption("3");
  for (const end = Date.now() + 30000; (await passes.textContent()) === before; await gm.waitForTimeout(50)) assert.ok(Date.now() < end, "the picked ring is read");
  assert.equal(await gm.evaluate(() => window.tornGone), 0, "the torn stars stay while another ring is read");
  await gm.locator("[data-torn-figure]").scrollIntoViewIfNeeded();
  await shot(gm, "ge3b-galaxy-chart-torn");
  assert.equal(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), hash0, "looking writes nothing");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log(`galaxy 3d e2e: ok (tier ${tier})`);
} finally {
  server.kill();
}
