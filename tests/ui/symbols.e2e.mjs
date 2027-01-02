// V12 acceptance in a real browser, against the built shell
// (scripts/build-shell.sh first). Usage:
//   node tests/ui/symbols.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// The GM chart draws in the diagrammatic grammar with a generated key that
// matches its marks; the Symbols screen switches to colour-coded and to a
// mix, changes one class's colour, and shows the symbols under every
// theme; the state hash never moves; the players' chart draws the same
// symbols under their theme (no colour under the one-colour theme).
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, more, seatMore } from "./nav.mjs";
import { ALL_THEMES } from "../../packages/skins/player/src/index.ts";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

const { screens, engines } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    collectErrors(page, errors);
    await startAt(page, base);
    await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])");
    const hash = await page.getAttribute("[data-state-hash]", "data-state-hash");
    const chartMark = (body) => page.locator(`.area-chart [role=button][aria-label^='${body}'] [data-mark]`).getAttribute("data-mark");

    // The chart opens as plain balls in a colour for each kind, and its key says the kinds.
    assert.match(await chartMark("Tarn"), /^disc solid #cc6600$/i, "Tarn is a rocky world");
    assert.match(await chartMark("Vault"), /#cc0000/i, "Vault is a gas giant");
    await page.getByText(/^Key · /).click();
    const kinds = await page.getByRole("figure", { name: "Key to the chart's marks" }).innerText();
    assert.match(kinds, /Rocky world[\s\S]*Gas giant/, "the key names the colours");
    await shot(page, "chart-key-kinds");

    // Diagrammatic on the chart, with a key generated from the marks.
    await go(page, "symbols");
    await page.getByRole("region", { name: "Symbols" }).getByRole("radio", { name: /^Diagrammatic/ }).click();
    await go(page, "system");
    await page.waitForFunction(() => /band/.test(document.querySelector(".area-chart [role=button][aria-label^='Tarn'] [data-mark]")?.getAttribute("data-mark") ?? ""));
    const tarn = await chartMark("Tarn");
    assert.match(tarn, /^disc band$/, "Tarn is an ocean world: banded disc");
    assert.match(await chartMark("Vault"), /stipple ring$/, "Vault is a ringed gas giant");
    await page.getByText(/^Key · /).click();
    const key = page.getByRole("figure", { name: "Key to the chart's marks" });
    assert.equal(await key.locator("[data-legend-key='planet/ocean']").getAttribute("data-legend-mark"), tarn, "the key draws Tarn's mark");
    const keys = await key.locator("[data-legend-key]").evaluateAll((els) => els.map((e) => e.dataset.legendKey));
    assert.deepEqual(keys.sort(), ["planet/barren", "planet/desert", "planet/gas-giant", "planet/ice", "planet/ocean", "planet/ringed"]);
    await shot(page, "chart-key");

    // The Symbols screen: colour-coded, then a colour of the GM's own.
    await go(page, "symbols");
    const sym = page.getByRole("region", { name: "Symbols" });
    await sym.getByRole("radio", { name: /^Colour-coded/ }).click();
    await sym.getByText(/SSE 3's own colours/).first().waitFor();
    assert.equal(await sym.getByText(/Placeholder colours/).count(), 0, "no placeholder colours are left");
    const previews = await sym.locator("[data-preview-theme]").count();
    assert.equal(previews, ALL_THEMES.length, "a preview under every theme");
    const one = ALL_THEMES.find((t) => t.supports.colours !== "full");
    const oneMark = await sym.locator(`[data-preview-theme='${one.id}'] [data-legend-key='planet/ocean']`).getAttribute("data-legend-mark");
    assert.doesNotMatch(oneMark, /#/, `${one.id} draws no colour`);
    assert.match(await sym.locator(`[data-preview-theme='${one.id}'] figcaption`).innerText(), /colour becomes a pattern/);
    await sym.locator("[data-class='planet/ocean'] input[type=color]").evaluate((el) => {
      el.value = "#123456";
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await sym.getByRole("radio", { name: /^Campaign symbols/ }).waitFor();
    assert.equal(await sym.getByRole("radio", { name: /^Campaign symbols/ }).getAttribute("aria-checked"), "true");
    // Mix: shading from the diagrammatic grammar on top of the colours.
    await sym.getByLabel("Take shading from").selectOption({ label: "Diagrammatic" });
    await shot(page, "symbols-desktop");
    assert.equal(await page.getAttribute("[data-state-hash]", "data-state-hash"), hash, "symbols never change the state hash");
    await go(page, "system");
    assert.equal(await chartMark("Tarn"), "disc band #123456", "the chart draws the GM's colour over the diagrammatic shading");
    assert.match(await chartMark("Ember"), /^disc solid #cc6600$/i, "Ember is a hot rock: V3's terrestrial colour");

    // SSE 3's colours: a pasted palette override, then a save's tag categories.
    await go(page, "symbols");
    await sym.getByText("Colours from SSE 3").click();
    await sym.getByLabel("SSE 3 palette overrides").fill(JSON.stringify({ "--body-gas-giant": "#224466", "--bg": "#000000" }));
    await sym.getByRole("button", { name: "Apply palette" }).click();
    const rep = sym.getByRole("status", { name: "SSE 3 colour import" });
    assert.match(await rep.innerText(), /Applied 1 of 2 V3 colours[\s\S]*--bg left: A theme colour/);
    await sym.getByLabel("SSE 3 save file").setInputFiles({ name: "starmap.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ coiCategories: [{ id: "owner", label: "Owner", color: "#3366aa", textColor: "#ffffff", tags: [] }], systems: [{ id: "s", name: "S", nodes: [{ id: "b", name: "B", parentId: "s", apparentColorHex: "#808080", icon_color: "#ffcc00" }] }] })) });
    await sym.locator("[data-tag-category='owner']").waitFor();
    assert.match(await rep.innerText(), /1 tag category[\s\S]*1 authored object colour[\s\S]*1 derived true colour/);
    await shot(page, "symbols-v3-import");
    assert.equal(await page.getAttribute("[data-state-hash]", "data-state-hash"), hash, "importing colours never changes the state hash");
    await go(page, "system");
    assert.match(await chartMark("Vault"), /#224466/i, "the chart draws the imported gas-giant colour");

    // Back to the shipped symbols.
    await go(page, "symbols");
    await sym.getByRole("button", { name: "Back to the shipped symbols" }).click();
    assert.equal(await sym.getByRole("radio", { name: /^Colour-coded/ }).getAttribute("aria-checked"), "true");

    // Map colours (OV4): the theme's eight map colours and a sample sector in the Atlas look, drawn from holdings by
    // the reach rule, with its key; pointing names the holder, the key lifts one territory; the GM's secret in pencil.
    const map = sym.locator("[data-map-colours]");
    await map.scrollIntoViewIfNeeded();
    assert.equal(await map.locator("[data-map-slot]").count(), 8, "eight map colours");
    const sample = map.locator("[data-map-sample]");
    assert.ok(Number(await sample.getAttribute("data-map-sample")) >= 5, "powers, a claim and an influence drawn");
    assert.ok((await sample.locator("[data-area-band]").count()) >= 9, "the Atlas look's band along the inside of each border");
    assert.ok((await sample.locator("[data-area-hatch]").count()) >= 1, "a claim is hatched");
    assert.ok((await sample.locator("[data-area-label]").count()) >= 2, "names lettered along the land");
    const stroke = (k) => sample.locator(`.areaset[data-status=holds][data-area=${k}] path.area`).evaluate((e) => getComputedStyle(e).stroke);
    assert.notEqual(await stroke("crown"), await stroke("league"), "neighbours never share a colour");
    assert.notEqual(await stroke("league"), await stroke("vesh"), "neighbours never share a colour");
    assert.equal(await sample.locator("[data-pencil]").count(), 0, "Explore shows no pencil");
    await sample.locator(".areaset[data-area=vesh] .hit").hover();
    assert.match(await map.locator("[data-map-point]").innerText(), /Vesh Compact holds this/);
    await map.locator("[data-area-row=crown]").hover();
    await sample.locator(".areaset.quiet").first().waitFor();
    assert.equal(await sample.locator(".areaset.lifted[data-area=crown]").count() >= 1, true, "the key lifts Meridian Crown");
    await shot(page, "map-colours-desk");
    await desk(page, "Edit");
    await sample.locator(".areaset[data-pencil]").first().waitFor();
    assert.match(await map.locator("[data-area-row=watch]").getAttribute("aria-label"), /not known to the table/);
    await more(page, "Night chart");
    await map.scrollIntoViewIfNeeded();
    await shot(page, "map-colours-night");
    await more(page, "Night chart");
    await desk(page, "Explore");
    assert.equal(await page.getAttribute("[data-state-hash]", "data-state-hash"), hash, "map colours never change the state hash");

    // Phone width: no sideways scroll.
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
    collectErrors(phone, errors);
    await startAt(phone, base);
    await phone.waitForSelector("[data-state-hash]:not([data-state-hash=''])");
    await go(phone, "symbols");
    const pw = await phone.evaluate(() => document.scrollingElement.scrollWidth);
    assert.ok(pw <= 390, `phone scrolls sideways (${pw}px)`);
    await phone.locator("[data-map-colours]").scrollIntoViewIfNeeded();
    await shot(phone, "map-colours-phone");

    // The players' chart: the same symbols under the player's theme.
    const players = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    collectErrors(players, errors);
    await players.goto(`${base}players.html`);
    await players.locator("[data-view='sse.view.card'] article").waitFor();
    await players.getByRole("group", { name: "Sensor data" }).getByRole("button", { name: "Scanned" }).click();
    const pmark = () => players.locator(".pchart [role=button][aria-label^='Tarn'] [data-mark]").getAttribute("data-mark");
    await seatMore(players);
    await players.getByLabel("Symbols").selectOption({ label: "Diagrammatic" });
    await players.waitForFunction(() => /band/.test(document.querySelector(".pchart [role=button][aria-label^='Tarn'] [data-mark]")?.getAttribute("data-mark") ?? ""));
    await players.getByLabel("Symbols").selectOption({ label: "Colour-coded" });
    await players.getByLabel("Theme").selectOption("chart");
    assert.match(await pmark(), /#[0-9A-F]{6}/i, "colour under a full-colour theme");
    await players.getByLabel("Theme").selectOption(one.id);
    assert.doesNotMatch(await pmark(), /#/, `no colour under ${one.id}`);
    await shot(players, "players-phosphor-symbols");
    assert.deepEqual(errors, []);
    console.log(`V12 ${name}: chart ${tarn} keyed; ${previews} theme previews; ${one.id} ocean ${oneMark}; state hash unchanged`);
    await browser.close();
  }
  console.log("PASS");
} finally {
  server.kill();
}
