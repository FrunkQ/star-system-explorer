// O1 (UI side) and LN1 (one lens) in a real browser, against the built shell
// (scripts/build-shell.sh first). Usage:
//   node tests/ui/light.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// The chart opens on its own colours. The one Lens control in the view controls chooses how marks are painted:
// pressing a band picks its first lens, pressing the lit band again steps to the next (LN1). Every lens that paints
// shows a legend chip with its honesty label and a legend saying what its colours mean; stubbed spectra are marked as
// stubbed. The star's colour under Eye is the one Node computes for the same derived scene. Choosing a lens never
// changes the state hash. The lens is kept for the device. Players get the same Lens control.
import "./chart-first.mjs";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { view } from "./nav.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { Session } from "../../packages/ui-contract/src/session.ts";
import { gmSeat } from "../../packages/ui-contract/src/seat.ts";
import { deriveScene } from "../../packages/ui-contract/src/derivation.ts";
import { describeLight, litFromSystem, paint } from "../../packages/ui-contract/src/light.ts";
import { lensBand, lensRecipe, viewLenses } from "../../packages/ui-contract/src/view-lens.ts";
import { VIEW_BAND_WORDS } from "../../packages/ui-contract/src/view-controls.ts";
import { nodeKernel } from "../../packages/ui-contract/test/node-kernel.ts";

const { chromium, firefox, webkit } = createRequire(import.meta.url)("playwright");
const doc = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), "utf8"));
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

// What Node paints for the GM's opening scene under each recipe.
const k = nodeKernel();
let expected;
try {
  const scene = doc("packages/shell/src/documents/kestrel.scene.json");
  const s = await Session.open(k.client, gmSeat(), scene.universe, [doc("packs/base-physics/pack.json"), doc("packages/shell/src/documents/kestrel.player-data.pack.json")]);
  const derived = await deriveScene(s, scene, doc("packages/shell/src/documents/derivations.base.json"));
  const { lights } = describeLight(litFromSystem(derived));
  expected = Object.fromEntries(recipes.map((r) => [r.id, paint(r, lights).get(STAR) ?? null]));
} finally {
  await k.close();
}
assert.match(expected.eye ?? "", /^#/, "the derived star has light");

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
    assert.equal(await vc.getAttribute("data-view-lens"), "symbols", "opens on the chart's own colours");
    assert.equal(await control.count(), 0, "the chart's own colours need no legend chip");
    assert.equal(await gm.locator(".ruler-side").getByRole("button", { name: /^Light:/ }).count(), 0, "no second chooser: the Light control is gone");
    const before = await starMark();
    const h0 = await hash();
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
      const want = expected[r.id];
      await gm.waitForFunction(
        ([a, w]) => {
          const m = document.querySelector(`.area-chart .body[data-address="${a}"] [data-mark]`)?.getAttribute("data-mark") ?? "";
          return w ? m.includes(w) : !m.includes("#");
        },
        [STAR, want],
        { timeout: 5000 },
      );
      assert.equal(await hash(), h0, `${r.id}: the state hash does not move`);
      if (r.id === "eye" || r.id === "mid-ir") await shot(gm, `o1-gm-${r.id}`);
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
    // Back round Visible to the chart's own colours: the symbology exactly, and no chip.
    await lens({ id: "symbols", band: "visible" });
    assert.equal(await starMark(), before, "back to the symbology exactly");
    assert.equal(await control.count(), 0);

    // Kept on this device across a reload.
    await lens({ id: "eye", band: "visible" });
    await gm.reload();
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    assert.equal(await vc.getAttribute("data-view-lens"), "eye");
    assert.equal(await control.getAttribute("data-light"), "eye");

    // Players: the same Lens control, light only from what their view gives; the device's one lens (Eye, kept above).
    const pl = await ctx.newPage();
    pl.on("pageerror", (e) => errors.push(`players: ${e.message}`));
    await pl.goto(`${base}players.html`);
    const plens = pl.locator(".soundbar [data-players-lens]");
    await plens.waitFor({ timeout: 20000 });
    assert.equal(await plens.getAttribute("data-players-lens"), "eye", "one lens per device");
    await plens.getByRole("button", { name: /^Lens:/ }).click();
    await pl.getByRole("group", { name: "Lens", exact: true }).last().getByRole("button", { name: "Infrared", exact: true }).click();
    // Infrared comes back on the lens last used there on this device (Near infrared, from the GM's walk above).
    await pl.waitForFunction(() => document.querySelector("[data-players-lens]")?.getAttribute("data-players-lens") === "near-ir");
    assert.equal(await pl.locator(".soundbar .light").getAttribute("data-honesty"), "mapped");
    await pl.waitForTimeout(300);
    await shot(pl, "o1-players-thermal");
    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`PASS ${name}: ${recipes.length} lenses reached through the one Lens control (press again to step), each with a legend and honesty label; star colour equals Node's; state hash unmoved; kept for the device; players have the same control`);
  }
} finally {
  server.kill();
}
