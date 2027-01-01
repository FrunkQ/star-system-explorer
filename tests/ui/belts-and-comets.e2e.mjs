// R4 in a real browser, against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/belts-and-comets.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// A grown system's far cloud sends comets in without anyone picking them: they are on the chart. Its card lists what is
// in it; naming one makes it a body of the system with its mass out of the cloud, and a passing star can be written down.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { more } from "./nav.mjs";
import { chromium, firefox, webkit, cli, collectErrors, settled, startAt, serve, shooter } from "./harness.mjs";

const { screens, engines } = cli();
const server = await serve();
const shot = shooter(screens);
try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
    collectErrors(gm, errors);
    await startAt(gm, server.base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await more(gm, "Make a system");
    const dlg = gm.getByRole("dialog", { name: "Make a system" });
    await dlg.getByRole("tab", { name: "Grow a new system" }).click();
    await dlg.getByLabel("Seed").fill("harvest");
    await dlg.getByRole("button", { name: "Grow it" }).click();
    await dlg.getByLabel("Formation result").waitFor({ timeout: 20000 });
    await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
    await gm.waitForFunction(() => document.querySelector("[aria-label='System on the chart']")?.getAttribute("data-viewing")?.includes("sys:@harvest"), null, { timeout: 15000 });
    await settled(gm);
    await shot(gm, "r4-chart");

    // The far cloud's card.
    const comet = gm.locator('.area-chart .body[aria-label^="Comet"]').first();
    await comet.waitFor({ timeout: 20000 });
    await comet.dispatchEvent("pointerdown");
    await gm.locator("[data-not-kept]").waitFor({ timeout: 8000 });
    await shot(gm, "r4-comet-card");
    await gm.locator("[data-home-cloud]").click();
    const card = gm.locator("[data-belt-bodies]");
    await card.locator("[data-member]").first().waitFor({ timeout: 20000 });
    await card.locator("[data-comets-a-century]").waitFor({ timeout: 20000 });
    await shot(gm, "r4-cloud-card");

    // Name the largest: it is real, and its mass has left the cloud.
    // (A new comet's cloud is the far one: only it has comets coming in and stars going by.)
    const first = card.locator("[data-member]").first();
    await first.getByRole("button", { name: "Name it" }).click();
    await first.getByLabel("Its name").fill("Old Snowball");
    await first.getByRole("button", { name: "Make it real" }).click();
    await gm.waitForFunction(() => /Old Snowball/.test(document.querySelector(".area-card h1, .area-card h2")?.textContent ?? ""), null, { timeout: 15000 });
    await settled(gm);
    await shot(gm, "r4-named");
    await gm.locator("[data-home-cloud]").click();
    await card.locator("[data-member][data-kept]").waitFor({ timeout: 15000 });
    assert.ok(Number(await card.locator("[data-belt-taken]").getAttribute("data-belt-taken")) > 0, "its mass is its own now");

    // A passing star, by hand: more comets than before.
    const often = async () => Number(await card.locator("[data-comets-a-century]").getAttribute("data-comets-a-century"));
    const before = await often();
    await card.locator("[data-add-pass]").click();
    await card.locator("[data-pass-ly]").fill("0.02");
    await shot(gm, "r4-passing-star");
    await card.getByRole("button", { name: "Write it down" }).click();
    await card.getByText("yours").first().waitFor({ timeout: 15000 });
    await gm.waitForFunction((b) => Number(document.querySelector("[data-comets-a-century]")?.getAttribute("data-comets-a-century")) > b, before, { timeout: 15000 });
    await shot(gm, "r4-after-star");
    console.log(`belts and comets e2e ${name}: ok (new comets a century ${before} -> ${await often()})`);
    await browser.close();
    assert.deepEqual(errors, [], `${name}: page errors`);
  }
} finally {
  server.kill();
}
