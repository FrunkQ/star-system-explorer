// V6 cutaway in a real browser, against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/cutaway.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// Open the Solar System, pick Earth, open the Cutaway (a way of looking in the World level's list since UF3): the cut shows the
// stack the kernel builds from Earth's own results (air, ocean under the
// basins, crust, mantle, the metal core with its dynamo, a water cloud deck),
// and the ladder lists them as the kernel words them, with the kernel's notes
// under a picked line. Jupiter, which had no cutaway before, sits on its 1 bar
// level. Once the cut is up the kernel is left alone (SR3: the view once asked for the same
// stack again after every answer). Nothing here changes the state hash.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, view } from "./nav.mjs";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

const { screens, engines } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);
const openSol = (page) => startAt(page, base, "sol", { timeout: 30000 });
// Counts the page's asks for a world stack, at the door to the kernel's worker.
const countAsks = () => {
  window.__stackAsks = 0;
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (m, ...rest) {
    if (typeof m?.request === "string" && m.request.includes('"read_world_stack"')) window.__stackAsks++;
    return post.call(this, m, ...rest);
  };
};
const asks = (page) => page.evaluate(() => window.__stackAsks);
const pick = async (page, name) => {
  const b = page.locator(`.area-chart .body[aria-label^="${name},"]`).first();
  await b.waitFor({ timeout: 30000 });
  await b.locator(".hit").click();
};

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    collectErrors(gm, errors);
    await gm.addInitScript(countAsks);
    await openSol(gm);
    await pick(gm, "Earth");
    await go(gm, "cutaway");
    await view(gm, "View style", "Chart");
    const cut = gm.locator("[data-cutaway]");
    await gm.waitForSelector('[data-cutaway^="u:"][data-source="built"]', { timeout: 60000 });
    // Nothing has changed, so nothing is asked: three seconds is time for dozens of asks if each answer brings another.
    const asked = await asks(gm);
    assert.ok(asked >= 1, "the cut asked for its stack");
    await gm.waitForTimeout(3000);
    assert.ok((await asks(gm)) - asked <= 1, `the open cut keeps asking the kernel: ${asked} asks, then ${await asks(gm)}`);
    const h0 = await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash");
    for (const k of ["atmosphere", "crust", "mantle", "core"]) assert.equal(await cut.locator(`[data-shell="${k}"]`).count(), 1, `Earth's ${k}`);
    assert.equal(await cut.locator("[data-within=ocean-basins]").count(), 1, "the ocean under its basins");
    const lines = cut.getByRole("list", { name: "Above, on and within Earth" }).locator("li");
    assert.ok((await lines.count()) >= 4);
    assert.match(await lines.first().innerText(), /Water, cloud deck\s+Atmosphere/);
    // The deepest line names the core: a liquid core, or the solid inner core carrying the outer core's dynamo.
    assert.match(await cut.locator("[data-ladder=core], [data-ladder=inner-core]").last().innerText(), /(Liquid core|Solid inner core), dynamo on\s+shell/);
    assert.match(await cut.locator("[data-held]").innerText(), /Not shown yet:/);
    await shot(gm, `cutaway-earth-${name}`);
    // Scale is the view controls' (one set of controls, Alex 23 Nov): Readable spreads depth on a log scale, Real draws it to scale.
    assert.equal(await cut.getAttribute("data-scale"), "log");
    const scaleBar = gm.getByRole("group", { name: "Scale" });
    await scaleBar.getByRole("button", { name: "Real", exact: true }).click();
    await gm.waitForSelector('[data-cutaway][data-scale="true"]');
    assert.match(await cut.locator("figcaption").innerText(), /to scale/);
    await scaleBar.getByRole("button", { name: "Readable", exact: true }).click();
    await gm.waitForSelector('[data-cutaway][data-scale="log"]');
    // HUD off: the slice and its marks without names or depth ticks; on brings them back.
    const named = await cut.locator("svg text").count();
    assert.ok(named > 0);
    const shells = await cut.locator("[data-shell]").count();
    await view(gm, "HUD", "Off");
    await gm.waitForSelector('[data-cutaway][data-hud="off"]');
    assert.equal(await cut.locator("svg text").count(), 0, "HUD off: no names or ticks");
    assert.equal(await cut.locator("[data-shell]").count(), shells, "the shells stay");
    await view(gm, "HUD", "On");
    await gm.waitForSelector('[data-cutaway][data-hud="on"]');
    assert.equal(await cut.locator("svg text").count(), named);

    // Jupiter: no cutaway before; now its decks sit about its 1 bar level over the deep envelope.
    await go(gm, "system");
    await pick(gm, "Jupiter");
    await go(gm, "cutaway");
    await gm.waitForFunction(() => document.querySelector("[data-cutaway]")?.getAttribute("data-cutaway")?.startsWith("u:") && /Jupiter/.test(document.querySelector("[data-cutaway] .ladder")?.getAttribute("aria-label") ?? ""), null, { timeout: 60000 });
    assert.equal(await cut.locator('[data-shell="envelope"]').count(), 1);
    assert.match(await cut.locator(".ladder").innerText(), /Ammonia ice, cloud deck/);
    await shot(gm, `cutaway-jupiter-${name}`);
    assert.equal(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), h0, "looking inside changes nothing");

    // Phone width: no sideways scroll.
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
    collectErrors(phone, errors);
    await openSol(phone);
    await pick(phone, "Earth");
    await go(phone, "cutaway");
    await view(phone, "View style", "Chart");
    await phone.waitForSelector('[data-cutaway^="u:"][data-source="built"]', { timeout: 60000 });
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no sideways scroll at phone width");
    await shot(phone, `cutaway-phone-${name}`);
    await browser.close();
    assert.deepEqual(errors, [], `${name}: page errors`);
    console.log(`cutaway e2e ${name}: ok`);
  }
} finally {
  server.kill();
}
