// R4 in a real browser, against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/belts-and-comets.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// A grown system's far cloud sends comets in without anyone picking them: they are on the chart. Its card lists what is
// in it; naming one makes it a body of the system with its mass out of the cloud, and a passing star can be written down.
// The chart opens with the brightest comet only; its ticks bring the rest or take them all away. Players see nothing of
// one until the game master says it is spotted, and what it is only once it is analysed.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { cameraBox, more } from "./nav.mjs";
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

    // One comet, not all of them; its viewer's ticks bring the rest, or leave comets and belts out.
    const comets = gm.locator('.area-chart .body[aria-label^="Comet"]');
    await comets.first().waitFor({ timeout: 20000 });
    assert.equal(await comets.count(), 1, "only the brightest, to begin with");
    const tick = async (id) => (await cameraBox(gm, "hud")).locator(`[data-hud-element='${id}']`);
    await (await tick("every-comet")).check();
    await gm.waitForFunction(() => document.querySelectorAll('.area-chart .body[aria-label^="Comet"]').length > 1, null, { timeout: 8000 });
    await shot(gm, "r4-every-comet");
    await (await tick("comets")).uncheck();
    await comets.first().waitFor({ state: "detached", timeout: 8000 });
    await (await tick("comets")).check();
    await (await tick("every-comet")).uncheck();
    await gm.keyboard.press("Escape");

    // The far cloud's card.
    const comet = comets.first();
    await comet.waitFor({ timeout: 20000 });
    await comet.dispatchEvent("pointerdown");
    await gm.locator("[data-not-kept]").waitFor({ timeout: 8000 });
    const long = Number(await gm.locator("[data-path-shape]").getAttribute("data-path-shape"));
    assert.ok(long > 0.25, `long and narrow: ${long}`);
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
    const after = await often();
    await shot(gm, "r4-after-star");

    // A player at the table: nothing of any comet until one is spotted, then that it is there, then what it is.
    const popup = gm.context().waitForEvent("page", { timeout: 3000 }).catch(() => null);
    await gm.getByRole("button", { name: "Share with players" }).click();
    (await popup)?.close();
    const pl = await gm.context().newPage();
    await pl.setViewportSize({ width: 1280, height: 860 });
    collectErrors(pl, errors, "player");
    await pl.goto(await gm.locator("[data-players-link]").first().getAttribute("data-players-link"));
    await pl.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
    const theirs = pl.getByText(/Unnamed comet/);
    await comet.waitFor({ timeout: 20000 });
    await comet.dispatchEvent("pointerdown");
    const found = gm.locator("[data-found-by]");
    await found.waitFor({ timeout: 8000 });
    assert.equal(await found.getAttribute("data-found-by"), "gm_only");
    assert.equal(await theirs.count() + (await pl.getByText("Old Snowball").count()), 0, "players have not found it, nor the one only named");
    await shot(pl, "r4-player-before");
    await found.getByRole("button", { name: "Spotted" }).click();
    await gm.locator("[data-found-by='heard_of']").waitFor({ timeout: 15000 });
    await pl.locator('.pchart .body[aria-label^="Unnamed comet"]').waitFor({ timeout: 20000 });
    await shot(gm, "r4-spotted");
    await shot(pl, "r4-player-spotted");
    await found.getByRole("button", { name: "Analysed" }).click();
    await gm.locator("[data-found-by='known']").waitFor({ timeout: 15000 });
    await pl.locator('.pchart .body[aria-label^="Unnamed comet"]').dispatchEvent("click");
    await pl.waitForFunction(() => /\d/.test(document.querySelector("[data-field='body.mass'] dd")?.textContent ?? ""), null, { timeout: 15000 });
    await shot(pl, "r4-player-analysed");
    console.log(`belts and comets e2e ${name}: ok (new comets a century ${before} -> ${after})`);
    await browser.close();
    assert.deepEqual(errors, [], `${name}: page errors`);
  }
} finally {
  server.kill();
}
