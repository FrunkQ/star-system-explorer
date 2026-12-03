// The system edit screen (world histories design 2G, WH8), in a real browser against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/system-edit.e2e.mjs [--screens <dir>]
// Open the Solar System on the Edit desk; the rail lists "Edit the system". The strip stands the system on end with the
// star's lines among its worlds; the key names the line either side; the star page draws the star diagram; New world
// moves its ghost along the strip and adds a world as one change; the constructs entry is a placeholder.
import "./chart-first.mjs";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { desk } from "./nav.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2);
const si = args.indexOf("--screens");
const screens = si >= 0 ? args.splice(si, 2)[1] : null;
const port = 9700 + Math.floor(Math.random() * 90);
const base = `http://localhost:${port}/`;
const server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));

try {
  for (const [vp, viewport] of [["desk", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
    const browser = await chromium.launch();
    const gm = await (await browser.newContext({ viewport, deviceScaleFactor: screens ? 2 : 1 })).newPage();
    const errors = [];
    gm.on("pageerror", (e) => errors.push(e.message));
    const shot = async (n, sel = "[data-system-edit]") => {
      if (screens) (mkdirSync(screens, { recursive: true }), await gm.locator(sel).first().screenshot({ path: `${screens}/${n}-${vp}.png` }));
    };
    await gm.goto(base);
    await gm.waitForSelector('[data-door="sol"]:not([disabled])', { timeout: 20000 });
    await gm.locator('[data-door="sol"]').click();
    // The Solar System itself, not the sample system the chart holds while Sol is still being worked out.
    await gm.locator('.area-chart .body[aria-label^="Jupiter,"]').first().waitFor({ timeout: 30000 });
    await gm.waitForTimeout(1500);
    await desk(gm, "Edit");
    await gm.waitForTimeout(600);
    const go = gm.locator('.rail [data-go="system-edit"]').first();
    if (!(await go.isVisible())) await gm.locator(".rail button").first().click();
    await go.click();
    await gm.waitForSelector("[data-system-edit] [data-tick]", { timeout: 30000 });

    // The strip: the Sun at the top, its worlds in order, the frost line between Mars and Jupiter.
    const order = await gm.locator("[data-system-edit] [data-strip-body], [data-system-edit] [data-tick]").evaluateAll((els) => els.map((e) => e.getAttribute("data-tick") ?? e.querySelector("span")?.firstChild?.textContent?.trim()));
    const at = (w) => order.indexOf(w);
    assert.ok(at("Mars") >= 0 && at("Jupiter") > at("Mars"), order.join(" "));
    assert.ok(at("water") > at("Mars") && at("water") < at("Jupiter"), `frost line between Mars and Jupiter: ${order.join(" ")}`);
    assert.ok(at("water-in") < at("Earth") && at("water-out") > at("Earth"), `Earth in the liquid-water zone: ${order.join(" ")}`);

    // A world: its page and the compact key, with only the lines either side.
    await gm.locator("[data-strip-body]", { hasText: "Earth" }).first().click();
    await gm.waitForSelector("[data-world-title]");
    const key = await gm.locator("[data-strip-key]").innerText();
    assert.match(key, /liquid-water zone/i, key);
    assert.doesNotMatch(await gm.locator("[data-system-edit]").innerText(), /shirt/i);
    await shot("1-earth");

    // The star page: the diagram with the star on it.
    await gm.locator("[data-strip-star]").click();
    await gm.waitForSelector("[data-hr-now]", { timeout: 30000 });
    await gm.waitForSelector("[data-hr-ready]", { timeout: 60000 });
    await shot("2-star");

    // New world: the ghost follows the distance slider.
    await gm.locator("[data-strip-add]").click();
    await gm.waitForSelector("[data-add-distance]");
    await gm.locator("[data-add-distance]").evaluate((el) => {
      el.value = String(Math.log(2.5 / 0.01) / Math.log(300 / 0.01));
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await gm.waitForSelector("[data-strip-ghost]");
    assert.match(await gm.locator("[data-add-au]").innerText(), /^2\.5\d* AU$/);
    await gm.waitForSelector("[data-add-kind]", { timeout: 30000 });
    // The kinds' turning globes: pre-drawn where shipped, else drawn live one at a time (as on the Classes page). Not
    // required: in the WH8 run headless Chromium drew none within 90 s while the shipped set's look was out of date.
    await gm.waitForSelector("[data-add-kinds] .turn", { timeout: 15000 }).catch(() => console.log(`system edit (${vp}): kind globes not drawn yet`));
    await gm.waitForTimeout(1500);
    await shot("3-new-world");
    const hash0 = await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash");
    const bodies0 = await gm.locator("[data-strip-body]").count();
    await gm.locator("[data-add-name]").fill("Ceres Two");
    await gm.locator("[data-add-kind]").first().click();
    await gm.waitForSelector("[data-world-title]", { timeout: 30000 });
    assert.equal(await gm.locator("[data-world-title]").innerText(), "Ceres Two");
    assert.equal(await gm.locator("[data-strip-body]").count(), bodies0 + 1);
    assert.notEqual(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), hash0, "the world was added");
    await shot("4-added");

    // Constructs: a placeholder for now.
    await gm.locator("[data-strip-construct]").click();
    await gm.waitForSelector("[data-construct-placeholder]");
    await shot("5-construct");

    assert.deepEqual(errors, [], errors.join("\n"));
    await browser.close();
    console.log(`system edit (${vp}): ok`);
  }
} finally {
  server.kill();
}
