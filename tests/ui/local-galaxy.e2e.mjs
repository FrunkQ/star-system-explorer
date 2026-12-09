// LG1, the Local galaxy map (SSE3 starmap parity F1, F1a, F2), in a real browser against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/local-galaxy.e2e.mjs [--screens <dir>]
// On the Edit desk two systems are placed by hand; the map then shows Traveller hexes, turns in 3D with a depth
// stretch, shows the galaxy's own stars round the centre system (the kernel's local_stars), draws True and Wireframe,
// links the two systems and takes the link away, sets a depth, and lists them.
import "./chart-first.mjs";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { desk, go, view } from "./nav.mjs";
import { chromium, cli, collectErrors, serve } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const port = server.port;

try {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(page);
  const shot = async (n) => {
    if (!screens) return;
    mkdirSync(screens, { recursive: true });
    await page.locator(".ys").first().screenshot({ path: `${screens}/${n}.png` });
  };
  await page.goto(`http://localhost:${port}/#chart`);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await go(page, "system");
  await desk(page, "Edit");
  await page.evaluate(() => (location.hash = "#chart/galaxy~systems"));
  const ys = page.locator(".ys");
  const map = ys.locator("figure.map svg");

  // Nothing placed yet: the galaxy's stars still show, round the campaign's system (here at the Sun's distance, as
  // the fixture has no star of its own).
  await ys.locator("[data-field-star]").first().waitFor({ state: "attached", timeout: 30000 });
  assert.match(await ys.locator("[data-local-problem]").innerText(), /Sun's distance/);

  // Two systems by hand: one grown where pressed, one near it.
  await ys.locator("[data-place-system]").click();
  const box = await map.boundingBox();
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.45);
  await page.mouse.down();
  await page.mouse.up();
  const form = ys.locator("[data-place-form]");
  await form.locator("[data-place-name]").fill("Anchor");
  await form.locator('[data-place-star="1"]').click();
  await form.locator("[data-place-grow]").click();
  await ys.locator("svg a.sys", { hasText: "Anchor" }).waitFor({ timeout: 60000 });
  const row = ys.locator("li", { has: page.locator("b", { hasText: "Anchor" }) }).first();
  await row.locator("[data-add-near]").click();
  await form.locator("[data-place-name]").fill("Outpost");
  await form.locator("[data-place-distance]").fill("3");
  await form.locator("[data-place-distance]").dispatchEvent("change");
  await form.locator('[data-place-star="0.3"]').click();
  await form.locator("[data-place-alone]").click();
  await ys.locator("svg a.sys", { hasText: "Outpost" }).waitFor({ timeout: 60000 });

  // Traveller hexes, a parsec across, with the subsector lines.
  await ys.locator("[data-map-grid-choice]").selectOption("traveller");
  await page.waitForFunction(() => document.querySelector(".ys svg")?.getAttribute("data-map-grid") === "traveller");
  assert.ok((await ys.locator("[data-grid] line").count()) > 20, "hexes drawn");
  await shot("1-chart-traveller");

  // The galaxy's own stars within 10 pc of Anchor, from the kernel.
  await ys.locator("[data-map-reach]").selectOption("10");
  await page.waitForFunction(() => Number(document.querySelector(".ys [data-local-said]")?.getAttribute("data-local-said")) > 20, null, { timeout: 60000 });
  const n = Number(await ys.locator("[data-local-said]").getAttribute("data-local-said"));
  assert.equal(await ys.locator("[data-field-star]").count(), n, "every star read is drawn");

  // Every star carries its arrow (where its velocity takes it in 10,000 years, against the centre); against the
  // stars' average the centre gets one of its own too.
  const arrowsNow = Number(await map.locator("[data-motion-arrows]").getAttribute("data-motion-arrows"));
  assert.ok(arrowsNow >= n * 0.8, `arrows on the stars (${arrowsNow} of ${n})`);
  await ys.locator("[data-map-against]").selectOption("lsr");
  await page.waitForFunction(() => document.querySelector(".ys [data-arrow].ours") !== null, null, { timeout: 10000 });
  await ys.locator("[data-map-against]").selectOption("centre");

  // LG2: the centre system's close passes, read when opened: real over the campaign's time, drawn elsewhere.
  const passes = ys.locator("[data-close-passes]");
  assert.equal(await passes.count(), 1, "the centre system offers its close passes");
  await passes.locator("summary").click();
  await page.waitForFunction(() => document.querySelector(".ys [data-close-passes]")?.getAttribute("data-close-passes") !== "" || /no star of its own|could not/.test(document.querySelector(".ys [data-close-passes]")?.textContent ?? ""), null, { timeout: 60000 });
  assert.match(await passes.innerText(), /real pass|No star of the galaxy's own has passed|no star of its own among the galaxy's/);
  await shot("1e-close-passes");

  // Every overlay from the one choice (SSE3's list): subsector borders without numbers, the compass with and without
  // distances, then Traveller hexes numbered once zoomed in far enough to read.
  const overlay = async (g) => {
    await ys.locator("[data-map-grid-choice]").selectOption(g);
    await page.waitForFunction((g) => document.querySelector(".ys svg")?.getAttribute("data-map-grid") === g, g);
  };
  await overlay("subsector");
  assert.ok((await ys.locator("[data-grid] line.thick").count()) > 0, "subsector borders");
  assert.equal(await ys.locator('[data-grid-word="hex"]').count(), 0, "no numbers on plain subsector hexes");
  await overlay("compass");
  assert.equal(await ys.locator('[data-grid-word="bearing"]').count(), 8, "eight bearings round the compass");
  assert.equal(await ys.locator('[data-grid-word="ring"]').count(), 0);
  await overlay("compass-scaled");
  assert.ok((await ys.locator('[data-grid-word="ring"]').count()) >= 3, "rings say their distance");
  assert.match(await ys.locator('[data-grid-word="ring"]').first().textContent(), /parsec|light year|pc|ly/);
  await shot("1b-chart-compass");
  await overlay("squares");
  assert.equal(await map.locator("[data-grid]").getAttribute("data-grid-fade"), "even", "the Chart's overlay is even");
  assert.ok((await ys.locator('[data-grid-word="edge"]').count()) > 4, "the Chart numbers its lines");
  await shot("1d-chart-squares");
  await overlay("traveller");
  const mb = await map.boundingBox();
  for (let i = 0; i < 8; i++) {
    await page.mouse.move(mb.x + mb.width / 2, mb.y + mb.height / 2);
    await page.mouse.wheel(0, -200);
  }
  await page.waitForFunction(() => document.querySelectorAll('.ys [data-grid-word="hex"]').length > 10, null, { timeout: 15000 });
  assert.match(await ys.locator('[data-grid-word="hex"]').first().textContent(), /^\d{4}$/);
  await shot("1c-traveller-numbered");
  await map.dispatchEvent("dblclick");

  // 3D, tilted, heights stretched; then a drag turns it.
  await view(page, "View style", "3D");
  await view(page, "Seen from", "Tilted");
  await page.waitForFunction(() => document.querySelector(".ys svg")?.getAttribute("data-map-style") === "3d");
  await ys.locator("[data-map-stretch]").selectOption("5");
  assert.ok((await ys.locator("svg .drop").count()) > 5, "drop lines to the plane");
  await shot("2-3d-tilted-stars");
  const before = await map.getAttribute("data-map-turn");
  const b2 = await map.boundingBox();
  await page.mouse.move(b2.x + b2.width * 0.3, b2.y + b2.height * 0.8);
  await page.mouse.down();
  await page.mouse.move(b2.x + b2.width * 0.5, b2.y + b2.height * 0.75, { steps: 6 });
  await page.mouse.up();
  assert.notEqual(await map.getAttribute("data-map-turn"), before, "a drag turns the map");
  await shot("3-3d-turned");

  // A field star says what it is and how it moves.
  await ys.locator("[data-field-star]").first().click({ force: true });
  await ys.locator("[data-field-card]").waitFor();
  assert.match(await ys.locator("[data-field-card]").innerText(), /km\/s/);

  // True and Wireframe.
  await view(page, "View style", "True");
  await page.waitForFunction(() => document.querySelector(".ys svg")?.getAttribute("data-map-style") === "true");
  await shot("4-true");
  await view(page, "HUD", "On");
  await overlay("compass-scaled");
  assert.ok((await ys.locator('[data-grid-word="ring"]').count()) >= 3, "the compass in True");
  assert.equal(await map.locator("[data-grid]").getAttribute("data-grid-fade"), "soft", "True fades its overlay like a HUD");
  await shot("4b-true-compass");
  await overlay("traveller");
  await view(page, "View style", "Wireframe");
  await page.waitForFunction(() => document.querySelector(".ys svg")?.getAttribute("data-map-style") === "wireframe");
  await shot("5-wireframe");
  // Vector: the overlay glows like a beam and fades as a HUD does.
  const wfb = page.getByRole("group", { name: "View style" }).first().locator("button").nth(3);
  for (let i = 0; i < 4 && !/Vector/.test(await wfb.innerText()); i++) await wfb.click();
  await page.waitForFunction(() => document.querySelector(".ys [data-grid]")?.classList.contains("vector-glow"), null, { timeout: 10000 });
  assert.equal(await map.locator("[data-grid]").getAttribute("data-grid-fade"), "soft");
  await shot("5b-vector");
  await view(page, "View style", "Chart");

  // Link the two, then take the link away.
  await ys.locator(`li:has(b:text("Anchor")) [data-link-from]`).first().click();
  await ys.locator("[data-link-armed]").waitFor();
  // Anchor and Outpost sit 3 pc apart on a 10 pc star field, so their marks can overlap: press Outpost itself.
  await ys.locator("svg a.sys", { hasText: "Outpost" }).dispatchEvent("click");
  const lf = ys.locator("[data-link-form]");
  await lf.locator("[data-link-name]").fill("the Short Hop");
  await lf.locator("[data-link-save]").click();
  await ys.locator("[data-route]").first().waitFor({ state: "attached", timeout: 15000 });
  assert.match(await ys.locator("[data-links]").innerText(), /the Short Hop/);
  await shot("6-linked");
  await ys.locator("[data-unlink]").first().click();
  await page.waitForFunction(() => !document.querySelector(".ys [data-route]"), null, { timeout: 15000 });

  // Set Outpost's depth: it stands on a stalk.
  await ys.locator(`li:has(b:text("Outpost")) [data-set-depth]`).first().click();
  await ys.locator("[data-depth-z]").fill("2");
  await ys.locator("[data-depth-save]").click();
  await page.waitForFunction(() => document.querySelectorAll(".ys svg .stalk").length >= 1, null, { timeout: 15000 });

  // The list.
  await ys.locator("[data-map-list]").click();
  assert.equal(await ys.locator("[data-system-list] tbody tr").count(), 2);
  await shot("7-list");

  assert.deepEqual(errors, [], "no page errors");
  console.log(`local-galaxy e2e: ok (${n} galaxy stars within 10 pc)`);
  await browser.close();
} finally {
  server.kill();
}
