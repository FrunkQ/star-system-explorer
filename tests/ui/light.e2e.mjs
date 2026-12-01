// O1 (UI side) and LN1 (one lens) in a real browser, against the built shell
// (scripts/build-shell.sh first). Usage:
//   node tests/ui/light.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// The Lens is True's alone (Alex, 1 Dec 2026): the chart keeps its own colours and shows no Lens and no legend chip.
// In True the one Lens control chooses how the picture is seen: pressing a band picks its first lens, pressing the lit
// band again steps to the next (LN1). Every lens shows a legend chip with its honesty label and a legend saying what
// its colours mean; stubbed spectra are marked as stubbed. Choosing a lens never changes the state hash. The lens is
// kept for the device and comes back with True. The players' chart has no Lens.
import "./chart-first.mjs";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { view } from "./nav.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { lensBand, lensRecipe, viewLenses } from "../../packages/ui-contract/src/view-lens.ts";
import { VIEW_BAND_WORDS } from "../../packages/ui-contract/src/view-controls.ts";

const { chromium, firefox, webkit } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2);
const si = args.indexOf("--screens");
const screens = si >= 0 ? args.splice(si, 2)[1] : null;
const engines = args.length ? args : ["chromium"];
const port = 9800 + Math.floor(Math.random() * 90);
const base = `http://localhost:${port}/`;
const server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));
const shot = async (page, n) => {
  if (screens) (mkdirSync(screens, { recursive: true }), await page.screenshot({ path: `${screens}/${n}.png` }));
};
// The lenses that paint a mark: every one of the one list with light of its own (not a composite of whole bands).
const lenses = viewLenses().filter((l) => lensRecipe(l) && !l.layers.some((x) => "view" in x.source));
const recipes = lenses.map((l) => ({ ...lensRecipe(l), band: lensBand(l) }));
const STAR = "u:kestrel/sys:1/body:0";

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const gm = await ctx.newPage();
    gm.on("pageerror", (e) => errors.push(e.message));
    await gm.goto(base + "#chart");
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await gm.waitForTimeout(1200);
    const hash = () => gm.locator("[data-state-hash]").getAttribute("data-state-hash");
    const control = gm.locator(".ruler-side .light");
    const vc = gm.locator("[data-view-controls]").first();
    const starMark = () => gm.locator(`.area-chart .body[data-address="${STAR}"] [data-mark]`).first().getAttribute("data-mark");
    const lensGroup = () => vc.getByRole("group", { name: "Lens", exact: true });
    // The chart: its own colours, no Lens in the Show fold, no legend chip.
    assert.equal(await vc.getAttribute("data-view-lens"), "symbols", "opens on the chart's own colours");
    assert.equal(await control.count(), 0, "the chart's own colours need no legend chip");
    assert.equal(await gm.locator(".ruler-side").getByRole("button", { name: /^Light:/ }).count(), 0, "no second chooser: the Light control is gone");
    await vc.locator("[data-view-more]").click();
    assert.equal(await lensGroup().count(), 0, "the chart has no Lens: it is True's alone");
    await vc.locator("[data-view-more]").click();
    const before = await starMark();
    const h0 = await hash();
    // True: the Lens is there.
    await vc.getByRole("group", { name: "View style" }).getByRole("button", { name: "True" }).click();
    await gm.waitForFunction(() => document.querySelector("[data-view-controls]")?.getAttribute("data-style") === "true");
    // A press on a band, pressed again until the lens is the one asked for (LN1: the lit band steps through its lenses).
    const lens = async (r) => {
      for (let i = 0; i < 8 && (await vc.getAttribute("data-view-lens")) !== r.id; i++) {
        await view(gm, "Lens", VIEW_BAND_WORDS[r.band]);
        await gm.waitForTimeout(60);
      }
      assert.equal(await vc.getAttribute("data-view-lens"), r.id, `${r.id}: reached by pressing ${r.band}`);
    };
    const panel = gm.getByRole("group", { name: "What the colours mean" });
    for (const r of recipes) {
      await lens(r);
      assert.equal(await vc.getAttribute("data-band"), r.band);
      await control.waitFor();
      assert.equal(await control.getAttribute("data-light"), r.id);
      const chip = control.locator("[data-legend-chip]");
      assert.match(await chip.innerText(), /colour/i, `${r.id}: the chip says what kind of colour`);
      assert.match(await chip.innerText(), /stubbed spectra/i, `${r.id}: stubbed spectra are marked`);
      await control.getByRole("button", { name: /^Colours:/ }).click();
      assert.ok((await panel.innerText()).includes(r.legend.slice(0, 30)), `${r.id}: legend shown`);
      await gm.keyboard.press("Escape");
      await panel.waitFor({ state: "detached" });
      assert.equal(await hash(), h0, `${r.id}: the state hash does not move`);
      if (r.id === "eye" || r.id === "mid-ir") await shot(gm, `ln1-gm-true-${r.id}`);
    }
    // Both corner panels open above their own button and close on ×, a press elsewhere and Escape (Alex, 23 Nov).
    for (const [cls, name, button] of [["light", "What the colours mean", /^Colours:/], ["sound", "Sound", /Sound/]]) {
      const c = gm.locator(`.ruler-side .${cls}`);
      const toggle = c.getByRole("button", { name: button });
      const group = gm.getByRole("group", { name });
      await toggle.click();
      const [p, t] = [await group.boundingBox(), await toggle.boundingBox()];
      assert.ok(p.y + p.height <= t.y, `${name}: the panel sits above its button (${p.y + p.height} > ${t.y})`);
      await group.locator("[data-panel-close]").click();
      await group.waitFor({ state: "detached" });
      await toggle.click();
      await gm.mouse.click(400, 300);
      await group.waitFor({ state: "detached" });
      await toggle.click();
      await gm.keyboard.press("Escape");
      await group.waitFor({ state: "detached" });
      await toggle.click();
      await toggle.click();
      await group.waitFor({ state: "detached" });
    }
    assert.equal(await hash(), h0, "opening and closing the panels changes nothing");
    // Why per body.
    await control.getByRole("button", { name: /^Colours:/ }).click();
    await panel.getByRole("button", { name: "Why is Tarn this colour?" }).click();
    assert.match(await panel.locator(".why").innerText(), /Stubbed/);
    await gm.keyboard.press("Escape");

    // Kept on this device across a reload, and back with True after the chart.
    await lens({ id: "mid-ir", band: "infrared" });
    await vc.getByRole("group", { name: "View style" }).getByRole("button", { name: "Chart" }).click();
    await gm.waitForFunction(() => document.querySelector("[data-view-controls]")?.getAttribute("data-view-lens") === "symbols");
    assert.equal(await starMark(), before, "the chart's marks are the symbology exactly");
    assert.equal(await control.count(), 0, "no legend chip on the chart");
    await gm.reload();
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await vc.getByRole("group", { name: "View style" }).getByRole("button", { name: "True" }).click();
    await gm.waitForFunction(() => document.querySelector("[data-view-controls]")?.getAttribute("data-view-lens") === "mid-ir");
    assert.equal(await control.getAttribute("data-light"), "mid-ir");

    // Players: their chart is illustrative, so no Lens and no legend chip.
    const pl = await ctx.newPage();
    pl.on("pageerror", (e) => errors.push(`players: ${e.message}`));
    await pl.goto(`${base}players.html`);
    await pl.locator(".soundbar").waitFor({ timeout: 20000 });
    assert.equal(await pl.locator("[data-players-lens]").count(), 0, "the players' chart has no Lens");
    assert.equal(await pl.locator(".soundbar .light").count(), 0);
    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`PASS ${name}: no Lens on the chart; ${recipes.length} lenses reached in True through the one Lens control (press again to step), each with a legend and honesty label; state hash unmoved; kept for the device and back with True; no Lens on the players' chart`);
  }
} finally {
  server.kill();
}
