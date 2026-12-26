// DG1 in a real browser, against the built shell (scripts/build-shell.sh first). Usage: node tests/ui/groundworks.e2e.mjs
// [chromium firefox webkit] [--screens <dir>]. On the ground of Earth: a press on the ground says it is natural; Shape the
// ground, pick Dig, press, and the pit is drawn before anything is written, with the rock it moves; Keep it writes one
// deed; a press in it then says artificial, dug out; the game master passes it off as natural and still reads the truth;
// Undo takes that back, and taking the work away gives back the ground that was there.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more } from "./nav.mjs";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

const { screens, engines } = cli();
const server = await serve();
const shot = shooter(screens);
const S = "[data-surface]";

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    collectErrors(gm, errors);
    await startAt(gm, server.base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await go(gm, "system");
    await more(gm, "Make a system");
    const dlg = gm.getByRole("dialog", { name: "Make a system" });
    await dlg.getByRole("tab", { name: "Import a V3 save" }).click();
    await dlg.getByRole("button", { name: "Try a sample save" }).click();
    await dlg.getByLabel("Import report").waitFor({ timeout: 8000 });
    await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
    const earth = gm.locator('.area-chart .body[aria-label^="Earth"]').first();
    await earth.waitFor({ timeout: 15000 });
    await earth.locator(".hit").click();
    await go(gm, "surface");
    await gm.waitForSelector(`${S} [data-landmark-row]`, { timeout: 30000 });
    await gm.locator("[data-landmark-row^='peak']").first().click();
    await gm.waitForSelector(`${S}:not([data-verdict=''])`, { timeout: 15000 });
    await gm.locator("[data-land]").click();
    await gm.waitForSelector(`${S}[data-phase='flying']`, { timeout: 30000 });
    await gm.locator("[data-skip]").click();
    await gm.waitForSelector(`${S}[data-phase='down']`, { timeout: 30000 });
    await gm.locator("[data-drone]").check();
    await gm.waitForTimeout(1500);

    const box = await gm.locator("[data-ground]").boundingBox();
    const press = (u, v) => gm.mouse.click(box.x + box.width * u, box.y + box.height * v);
    const title = gm.locator("[data-spot-title]");
    const spot = [0.45, 0.66];
    await press(...spot);
    await title.waitFor({ timeout: 5000 });
    assert.equal(await title.innerText(), "Natural ground");
    assert.equal(await gm.locator("[data-spot-away]").count(), 0, "nothing to take away");
    await shot(gm, "dg1-natural");

    // Dig: drawn at once, written only when it is kept.
    const writes = () => gm.locator("[data-revision]").first().getAttribute("data-revision");
    const bare = await writes();
    await gm.locator("[data-shape-ground]").click();
    assert.equal(await title.count(), 0, "the label makes way for the tools");
    await gm.locator("[data-ground-tool='dig']").click();
    assert.match(await gm.locator("[data-ground-says]").innerText(), /Press the ground/);
    const t0 = Date.now();
    await press(...spot);
    await gm.waitForFunction(() => /digs out/.test(document.querySelector("[data-ground-says]")?.textContent ?? ""), null, { timeout: 5000 });
    console.log(`  press to rock moved: ${Date.now() - t0} ms: ${await gm.locator("[data-ground-says]").innerText()}`);
    assert.equal(await writes(), bare, "nothing is written until it is kept");
    await gm.waitForTimeout(1500);
    await shot(gm, "dg1-digging");
    await gm.locator("[data-ground-name]").fill("Survey pit");
    await gm.locator("[data-ground-keep]").click();
    const t1 = Date.now();
    await gm.waitForFunction(() => /Press the ground/.test(document.querySelector("[data-ground-says]")?.textContent ?? ""), null, { timeout: 10000 });
    console.log(`  keep to kept: ${Date.now() - t1} ms`);
    await gm.waitForFunction((h) => document.querySelector("[data-revision]")?.getAttribute("data-revision") !== h, bare, { timeout: 10000 });
    await gm.locator("[data-ground-tools-close]").click();

    // The label: artificial, dug out; then passed off as natural, which the game master still sees through.
    await press(...spot);
    await gm.waitForFunction(() => /^Artificial: dug out, [\d.]+ m$/.test(document.querySelector("[data-spot-title]")?.textContent ?? ""), null, { timeout: 10000 }).catch(async () => assert.fail(`a press in the pit says: ${await gm.locator("[data-ground-spot]").innerText()}`));
    assert.match(await gm.locator("[data-ground-spot]").innerText(), /Survey pit/);
    await shot(gm, "dg1-artificial");
    await gm.locator("[data-spot-natural]").check();
    await gm.locator("[data-spot-natural-name]").waitFor({ timeout: 10000 });
    await gm.locator("[data-spot-natural-name]").fill("Old Hollow");
    await gm.locator("[data-spot-natural-name]").press("Enter");
    await gm.getByText("Players are told it is a natural feature, Old Hollow.").waitFor({ timeout: 10000 });
    assert.match(await title.innerText(), /^Artificial: dug out/);
    await shot(gm, "dg1-natural-for-players");

    // Take it away: the ground is natural again; one Undo brings the work back.
    await gm.locator("[data-spot-away]").click();
    await gm.waitForFunction(() => document.querySelector("[data-spot-title]")?.textContent === "Natural ground", null, { timeout: 10000 });
    await gm.keyboard.press("Control+z");
    await gm.waitForFunction(() => /^Artificial: dug out/.test(document.querySelector("[data-spot-title]")?.textContent ?? ""), null, { timeout: 10000 });

    // The baked ground, which Wireframe and True draw, holds the same pit.
    await gm.locator("[data-spot-close]").click();
    await gm.locator('[data-frame-chip="View style"]').click();
    await gm.locator("[data-chip-tray]").getByRole("group", { name: "View style" }).getByRole("button", { name: "Wireframe" }).first().click();
    await gm.waitForTimeout(6000);
    await press(...spot);
    await gm.waitForFunction(() => /^Artificial: dug out/.test(document.querySelector("[data-spot-title]")?.textContent ?? ""), null, { timeout: 10000 });
    await shot(gm, "dg1-wireframe");

    assert.deepEqual(errors, [], `${name}: no page errors`);
    console.log(`${name}: ok`);
    await browser.close();
  }
} finally {
  server.kill();
}
