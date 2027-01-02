// LG1, the Local galaxy map (SSE3 starmap parity F1, F1a, F2), in a real browser against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/local-galaxy.e2e.mjs [--screens <dir>]
// On the Edit desk two systems are placed by hand; the map then shows Traveller hexes, turns in 3D with a depth
// stretch, shows the galaxy's own stars round the centre system (the kernel's local_stars), draws True and Wireframe,
// links the two systems and takes the link away, sets a depth, and lists them.
import "./chart-first.mjs";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { desk, go, view } from "./nav.mjs";
import { groundTrip } from "./ground-trip.mjs";
import { chromium, cli, collectErrors, serve, startAt } from "./harness.mjs";
import { TRUE } from "./true.mjs";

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
    await page.locator(".ys, .gal, .s3d").first().screenshot({ path: `${screens}/${n}.png` });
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
  assert.ok(Number(await ys.locator("[data-grid]").getAttribute("data-grid-lines")) > 20, "hexes drawn");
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
  // The HUD's Paths of motion take them away: Names leaves no lines.
  await view(page, "HUD", "Names");
  assert.equal(await map.locator("[data-motion-arrows]").count(), 0, "no arrows with the lines off");
  await view(page, "HUD", "Names and lines");
  await map.locator("[data-motion-arrows]").waitFor({ state: "attached", timeout: 10000 });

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
  assert.ok(Number(await ys.locator("[data-grid]").getAttribute("data-grid-thick")) > 0, "subsector borders");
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
  if (TRUE) {
    await view(page, "View style", "True");
    await page.waitForFunction(() => document.querySelector(".ys svg")?.getAttribute("data-map-style") === "true");
    // The stars are the renderer's own light, all of them, with the sky's beyond (GZ18).
    await page.waitForFunction(() => document.querySelector(".ys figure.map")?.getAttribute("data-map-light") === "gpu", null, { timeout: 60000 });
    const lit = page.locator(".ys [data-local-stars]");
    assert.equal(Number(await lit.getAttribute("data-local-stars")), n + 2, "every star of the map is one of light, and so are Anchor and Outpost");
    assert.equal(await ys.locator("[data-field-star]").count(), 0, "and none is drawn twice");
    await page.waitForFunction(() => Number(document.querySelector(".ys [data-local-beyond]")?.getAttribute("data-local-beyond")) > 100, null, { timeout: 90000 });
    await shot("4-true");
    // It fills the stage, and a drag turns it.
    const [pic, whole] = [await map.boundingBox(), await ys.boundingBox()];
    assert.ok(pic.width === whole.width && pic.height === whole.height && pic.width > 1400, "edge to edge");
    const t0 = await map.getAttribute("data-map-turn");
    await page.mouse.move(pic.x + 300, pic.y + 500);
    await page.mouse.down();
    await page.mouse.move(pic.x + 420, pic.y + 540, { steps: 4 });
    await page.mouse.up();
    assert.notEqual(await map.getAttribute("data-map-turn"), t0, "a drag turns the camera");
    // A star of light is found by the hand: rest on one and it says what it is, press it and its card opens.
    await ys.getByRole("button", { name: "Put it away" }).click();
    const found = async () => {
      for (let y = 120; y < pic.height - 60; y += 22)
        for (let x = 120; x < pic.width - 420; x += 22) {
          await page.mouse.move(pic.x + x, pic.y + y);
          if (await ys.locator("[data-near-star]").count()) return [pic.x + x, pic.y + y];
        }
      return null;
    };
    const at = await found();
    assert.ok(at, "a star under the hand");
    await page.mouse.click(at[0], at[1]);
    await ys.locator("[data-field-card]").waitFor();
    // The wheel is a flight to the star under the hand, as the Grand Zoom's: that star keeps its place on the picture
    // while the rest go by, each at its own distance, and going back leads home.
    const ring = async (name) => {
      const b = await ys.locator("svg a.sys", { hasText: name }).locator("circle.ours").first().boundingBox();
      return [b.x + b.width / 2, b.y + b.height / 2];
    };
    const zoom = async () => Number(await map.getAttribute("data-zoom"));
    const settled = async () => {
      for (let was = NaN, i = 0; i < 40; i++) {
        const now = await zoom();
        if (now === was) return now;
        was = now;
        await page.waitForTimeout(200);
      }
      return zoom();
    };
    const [a0, o0, z0] = [await ring("Anchor"), await ring("Outpost"), await settled()];
    await page.mouse.move(a0[0], a0[1]);
    for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -120);
    const z1 = await settled();
    const [a1, o1] = [await ring("Anchor"), await ring("Outpost")];
    assert.ok(z1 > z0 * 1.3, `the wheel comes closer: ${z0} to ${z1}`);
    assert.ok(Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) < 1.5, `the star flown to keeps its place: ${a0} to ${a1}`);
    assert.ok(Math.hypot(o1[0] - a1[0], o1[1] - a1[1]) > Math.hypot(o0[0] - a0[0], o0[1] - a0[1]) * 1.2, "and its neighbour draws away");
    for (let i = 0; i < 5; i++) await page.mouse.wheel(0, 120);
    assert.ok((await settled()) < z1 / 1.3, "and back");
    // Placing works by the same camera: the ghost says how far from the nearest system the press would land.
    await ys.locator("[data-place-system]").click();
    await page.mouse.move(pic.x + 500, pic.y + 520);
    assert.match(await ys.locator("[data-place-readout]").textContent(), /from (Anchor|Outpost), bearing/);
    await page.keyboard.press("Escape");
    await view(page, "HUD", "Names and lines");
    await overlay("compass-scaled");
    assert.ok((await ys.locator('[data-grid-word="ring"]').count()) >= 3, "the compass in True");
    assert.equal(await map.locator("[data-grid]").getAttribute("data-grid-fade"), "soft", "True fades its overlay like a HUD");
    await shot("4b-true-compass");
    await overlay("traveller");
    // Pushed on past the farthest out, it is the galaxy: our own, which the wheel always goes out to, whatever was picked.
    await page.mouse.move(pic.x + 500, pic.y + 520);
    for (let i = 0; i < 40 && /~systems/.test(page.url()); i++) (await page.mouse.wheel(0, 240), await page.waitForTimeout(i < 24 ? 50 : 600));
    assert.match(page.url(), /#chart\/galaxy\/\/home$/, "out to the galaxy");
    await page.evaluate(() => (location.hash = "#chart/galaxy~systems"));
    await map.waitFor();
  }
  await view(page, "View style", "Wireframe");
  await page.waitForFunction(() => document.querySelector(".ys svg")?.getAttribute("data-map-style") === "wireframe");
  await shot("5-wireframe");
  // Vector: the overlay glows like a beam and fades as a HUD does.
  const wfb = page.locator("[data-chip-tray]").getByRole("group", { name: "View style", exact: true }).locator("button").nth(2);
  for (let i = 0; i < 5; i++) {
    if (!(await wfb.isVisible())) await page.locator('[data-frame-chip="View style"]').click();
    if (/Vector/.test(await wfb.innerText())) break;
    await wfb.click();
  }
  if (await wfb.isVisible()) await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.querySelector(".ys [data-grid]")?.classList.contains("vector-glow"), null, { timeout: 10000 });
  assert.equal(await map.locator("[data-grid]").getAttribute("data-grid-fade"), "soft");
  await shot("5b-vector");
  // UR5b: one turn of the wheel goes out from here to the galaxy's own level and back in, in Wireframe and on the chart.
  // The hand rests while a level is on its way: turned on through that wait, the wheel goes past the level, as it should.
  const arrived = () => page.waitForFunction(() => document.querySelector("[data-between-levels]")?.hidden, null, { timeout: 60000 });
  // One notch: at twice the sharpness this browser hands the page half of what the hand turned.
  const notch = 120 * (await page.evaluate(() => devicePixelRatio));
  const wheelTo = async (way, there) => {
    const b = await page.locator("[data-level-page], [data-level-picture]").first().boundingBox();
    await page.mouse.move(b.x + b.width * 0.4, b.y + b.height * 0.6);
    for (let i = 0; i < 90 && !(await page.locator(there).count()); i++) (await page.mouse.wheel(0, way === "in" ? -notch : notch), await page.waitForTimeout(120), await arrived());
    await page.locator(there).first().waitFor({ timeout: 60000 });
    await arrived();
  };
  const here = ".ys [data-level-page='local'] [data-system]";
  // The hand stops at the level itself: its mark comes with a read of its own, and turned on through that the wheel passes the level.
  const out = async () => (await wheelTo("out", "[data-galaxy-3d]"), await page.locator("[data-galaxy-3d] [data-place-mark]").first().waitFor({ timeout: 60000 }));
  await out();
  await wheelTo("in", here);
  // UR6: and on into the system under the hand and back out to the stars, with no press.
  const into = ys.locator("svg a.sys", { hasText: "Anchor" });
  const named = await into.getAttribute("data-system");
  for (let i = 0; i < 90 && (await into.count()); i++) {
    const m = await into.locator("circle").first().boundingBox().catch(() => null);
    if (m) await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
    await page.mouse.wheel(0, -notch);
    await page.waitForTimeout(120);
    await arrived();
  }
  await page.locator(".s3d").waitFor({ timeout: 60000 });
  await arrived();
  assert.ok(decodeURIComponent(page.url()).includes(named), `the wheel goes in to the system under the hand: ${page.url()}`);
  assert.equal(await page.locator("[data-level-picture]").count(), 1, "one picture");
  await shot("5d-wheel-in-to-a-system");
  await wheelTo("out", here);
  const [back, sheet2] = [await into.boundingBox(), await map.boundingBox()];
  assert.ok(back && back.x + back.width > sheet2.x && back.x < sheet2.x + sheet2.width, "and out of it again, at that system");
  await out();
  await wheelTo("in", here);
  await view(page, "View style", "Chart");
  await wheelTo("out", ".gal [data-level-page='galaxy']");
  await page.locator(".gal [data-level-page='galaxy'] [data-place-mark]").first().waitFor({ timeout: 60000 });
  await shot("5c-wheel-out-to-the-galaxy");
  await wheelTo("in", here);
  assert.equal(await page.locator("[data-level-page]").count(), 1, "one page at a time");
  // It comes in on the campaign's own systems: the first of them is on the page.
  const [mark, sheet] = [await ys.locator("svg a.sys").first().boundingBox(), await map.boundingBox()];
  assert.ok(mark.x > sheet.x && mark.x < sheet.x + sheet.width && mark.y > sheet.y && mark.y < sheet.y + sheet.height, "the campaign's own systems are on the page");
  await map.dispatchEvent("dblclick");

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

  // UR7: and the last of the way, from a whole system to the ground of a world in it and back up, in Wireframe.
  const down = await browser.newPage({ viewport: { width: 560, height: 620 } });
  const its = collectErrors(down);
  await startAt(down, server.base, "sol");
  await groundTrip(down, "Wireframe", "8-wheel-to-ground", (p, name) => screens && p.screenshot({ path: `${screens}/${name}.png` }));
  assert.deepEqual(its, [], "nor on the way to the ground");
  console.log(`local-galaxy e2e: ok (${n} galaxy stars within 10 pc)`);
  await browser.close();
} finally {
  server.kill();
}
