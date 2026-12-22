// V1 acceptance in a real browser, against the built shell's player page
// (scripts/build-shell.sh first). Usage:
//   node tests/ui/players.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// Checks: the five player views draw the kernel's live scenes for the
// everyone audience before and after the GM's Scanned tap (stand-in control); unknown facts keep their placeholders; selection is shared; the
// table sorts; the screen is the one frame (UF5); keyboard reaches the chart; no sideways scroll on a phone.
import "./chart-first.mjs";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium, firefox, webkit, cli, collectErrors, serve } from "./harness.mjs";
import { openCard } from "./nav.mjs";

const { screens, engines } = cli();
const server = await serve();
const port = server.port;
const url = `http://localhost:${port}/players.html`;

const text = async (loc) => (await loc.innerText()).replace(/\s+/g, " ").trim();
try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    collectErrors(page, errors);
    await page.goto(url);
    const card = page.locator("[data-view='sse.view.card'] article");
    await card.waitFor();
    assert.match(await text(page.locator("footer.status")), /live from the kernel for the everyone audience · scene [0-9a-f]{10}/);
    assert.equal(await card.getAttribute("aria-label"), "Tarn", "the first body is in focus");
    assert.equal(await text(card.locator("[data-field='body.mass'] dd")), "not yet scanned");
    const unplaced = page.locator("[aria-label='Position not known']");
    assert.match(await text(unplaced), /Tarn/, "an unscanned orbit is not drawn by guess");
    assert.equal(await text(page.locator("[data-view='sse.view.readout']").first().locator(".big")), "not yet scanned");
    const beforeText = await text(page.locator("[data-view='sse.view.text']"));

    await page.getByRole("group", { name: "Sensor data" }).getByRole("button", { name: "Scanned" }).click();
    await page.waitForFunction(() => document.querySelector("[data-view='sse.view.card'] [data-field='body.mass'] dd")?.textContent?.includes("Earth"));
    const mass = await text(card.locator("[data-field='body.mass'] dd"));
    const temp = await text(card.locator("[data-field='planet.surface_temperature'] dd"));
    assert.equal(temp, "270 to 290 K", "band precision from the data view");
    assert.equal(await text(card.locator("[data-field='story.resources'] dd")), "survey required");
    assert.ok(await page.locator("[role=meter]").isVisible(), "gauge drawn");
    assert.equal(await text(page.locator(".lamp .state")), "ON", "hazard light lit by the hazard tag");
    const afterText = await text(page.locator("[data-view='sse.view.text']"));
    assert.match(afterText, /Oceans cover 71 % of it\./);
    const chartBody = page.locator("[data-view='sse.view.chart'] [role=button][aria-label^='Tarn']");
    await chartBody.waitFor();

    // Shared selection: pick Vault in the table; the card and text follow.
    const table = page.locator("[data-view='sse.view.table']");
    await table.getByRole("button", { name: "Vault" }).click();
    await page.waitForFunction(() => document.querySelector("[data-view='sse.view.card'] article")?.getAttribute("aria-label") === "Vault");
    assert.match(await text(page.locator("[data-view='sse.view.text'] blockquote")), /third moon sings/);
    // Sorting: Mass ascending puts unknowns last.
    await table.getByRole("button", { name: /^Mass/ }).click();
    const order = await table.locator("tbody th").allInnerTexts();
    assert.equal(order[order.length - 1].trim() !== "Tarn", true);
    assert.equal(await table.locator("th[aria-sort='ascending']").count(), 1);
    // Keyboard: the chart's body is focusable and selects with Enter.
    await chartBody.focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector("[data-view='sse.view.card'] article")?.getAttribute("aria-label") === "Tarn");

    if (screens && name === "chromium") {
      mkdirSync(screens, { recursive: true });
      await page.screenshot({ path: `${screens}/players-desktop.png`, fullPage: true });
    }

    // The one frame (UF5): the eight levels read only, with only the level in view named; the picture fills what the
    // card leaves; the rail, one line of words, and no way to move time.
    const levels = page.locator("[data-seat-levels]");
    assert.equal(await levels.locator("[data-level]").count(), 8);
    assert.equal(await text(levels.locator("[data-current] h1")), "Kestrel");
    assert.equal(await levels.locator("button, a").count(), 0, "a player's level line is read, not pressed");
    assert.match(await text(page.locator("[data-frame-words]")), /Kestrel: the worlds you know/);
    const picture = await page.locator("[data-seat-picture=framed]").boundingBox();
    assert.ok(picture.width >= 1438 && picture.height >= 700, `the picture is the screen (${picture.width} by ${picture.height})`);
    assert.equal(await page.locator("[data-frame-rail] button:disabled").count(), 3, "Measure and Postcards say they wait, and the flat chart has one view, so Home does too");
    assert.equal(await page.locator("[data-frame-chips]").count(), 0, "the flat chart has one view, so no chips");
    // In 3D the player's own view is on the chips, and Home rings it home.
    await page.goto(`${url}?screen=players.bridge-3d.screen.json`);
    await page.locator("[data-seat-picture=framed]").waitFor({ timeout: 30000 });
    assert.equal(await page.locator("[data-frame-rail] button:disabled").count(), 2, "Home is live in 3D");
    const from = page.locator('[data-frame-chip="Seen from"]');
    await from.click();
    await page.getByRole("group", { name: "Seen from", exact: true }).getByRole("button", { name: "Above" }).click();
    await page.waitForFunction(() => /Above/.test(document.querySelector('[data-frame-chip="Seen from"]')?.textContent ?? ""));
    await page.close();

    const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
    collectErrors(phone, errors);
    await phone.goto(url);
    await phone.locator("[data-view='sse.view.chart']").waitFor();
    assert.equal(await phone.locator("[data-view='sse.view.card']").count(), 0, "on a phone the card waits, so the chart is seen");
    await openCard(phone);
    await phone.locator("[data-view='sse.view.card'] article").waitFor();
    await phone.getByRole("button", { name: "Scanned" }).click();
    await phone.waitForTimeout(200);
    const w = await phone.evaluate(() => document.scrollingElement.scrollWidth);
    assert.ok(w <= 390, `player screen scrolls sideways on a phone (${w}px)`);
    const h = await phone.evaluate(() => document.scrollingElement.scrollHeight);
    assert.ok(h <= 845, `player screen is the phone's screen, not a page (${h}px)`);
    if (screens && name === "chromium") await phone.screenshot({ path: `${screens}/players-phone.png`, fullPage: true });
    await browser.close();
    assert.deepEqual(errors, [], "no page errors");
    console.log(`V1 ${name}: ${JSON.stringify({ mass, temp, before: beforeText.slice(0, 80), after: afterText.slice(0, 120), phoneWidth: w })}`);
    console.log(`PASS ${name}`);
  }
} finally {
  server.kill();
}
