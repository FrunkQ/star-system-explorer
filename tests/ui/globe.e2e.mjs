// V6 part 4 in a real browser, against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/globe.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// Add the sample V3 save (Sol) to the campaign, pick Earth, open the Body
// screen: the globe is drawn from the kernel's six surface tiles and says
// Earth is mostly under water; arrow keys turn it. Tarn (a mock-up picture the
// kernel does not resolve) says it has no surface and no cutaway yet, and why.
// On a phone the screen menu
// reaches the Body screen.
import "./chart-first.mjs";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { go, more } from "./nav.mjs";
import { createRequire } from "node:module";

const { chromium, firefox, webkit } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2);
const si = args.indexOf("--screens");
const screens = si >= 0 ? args.splice(si, 2)[1] : null;
const engines = args.length ? args : ["chromium"];
const port = 9700 + Math.floor(Math.random() * 90);
const base = `http://localhost:${port}/`;
const server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));
/** Pixels of an element as the user sees them (works for 2D and GPU canvases alike). */
const pixelsOf = async (page, loc) => {
  const b64 = (await loc.screenshot()).toString("base64");
  return page.evaluate(async (b) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    const at = (x, y) => Array.from(g.getImageData(x, y, 1, 1).data).slice(0, 3);
    return { centre: at(img.width >> 1, img.height >> 1), corner: at(1, 1) };
  }, b64);
};
const shot = async (page, n) => {
  if (screens) (mkdirSync(screens, { recursive: true }), await page.screenshot({ path: `${screens}/${n}.png` }));
};

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    gm.on("pageerror", (e) => errors.push(e.message));
    await gm.goto(base + "#chart");
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });

    // Tarn first: the mock-up's picture of a world has neither surface tiles nor a world stack.
    await gm.locator('.area-chart .body[aria-label^="Tarn"]').first().click();
    await go(gm, "body");
    await gm.waitForSelector('[data-body="no-surface"]', { timeout: 15000 });
    assert.match(await gm.locator("[data-body]").innerText(), /No surface for Tarn yet/);
    await gm.waitForSelector('[data-cutaway="none"]');
    assert.match(await gm.locator("[data-cutaway]").innerText(), /not a world the kernel resolves/);

    // Add the sample Sol, pick Earth, open the Body screen.
    await go(gm, "system");
    await more(gm, "Make a system");
    const dlg = gm.getByRole("dialog", { name: "Make a system" });
    await dlg.getByRole("tab", { name: "Import a V3 save" }).click();
    await dlg.getByRole("button", { name: "Try a sample save" }).click();
    await dlg.getByLabel("Import report").waitFor({ timeout: 8000 });
    await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
    await gm.locator('.area-chart .body[aria-label^="Earth"]').first().waitFor({ timeout: 15000 });
    assert.equal(await gm.locator(".area-chart [data-authored-import]").count(), 1, "an imported V3 system says its names and values are authored, not modelled");
    await gm.locator('.area-chart .body[aria-label^="Earth"]').first().locator(".hit").click();
    await go(gm, "body");
    const t0 = Date.now();
    await gm.waitForSelector("[data-body] [data-tier]:not([data-tier='']) canvas", { timeout: 30000 });
    const built = Date.now() - t0;
    const covers = await gm.locator("[data-covers]").innerText();
    const water = Number(/(\d+)% under water/.exec(covers)?.[1] ?? "0");
    assert.ok(water > 40, `Earth is mostly under water: ${covers}`);
    assert.ok((await gm.locator("[data-regime]").innerText()).length > 0, "the regime is named");
    const globe = gm.locator("[data-body] [data-tier]");
    assert.match(await globe.getAttribute("aria-label"), /Globe of Earth \(sample\)\. Earth \(sample\): \d+% under water/);
    // The disk is drawn (whatever the tier): its centre is not the page's ground.
    await gm.waitForTimeout(300);
    const px = await pixelsOf(gm, globe);
    assert.notDeepEqual(px.centre, px.corner, "the globe is drawn");
    const before = px.centre.join(",");
    // It may open facing its largest storm (Body.svelte), so the turn is read from where it started.
    await gm.waitForSelector("[data-body] [data-tier]:not([data-facing])", { timeout: 30000 });
    const lon0 = Number(await globe.getAttribute("data-lon"));
    await globe.focus();
    await gm.keyboard.press("Shift+ArrowRight");
    await gm.keyboard.press("Shift+ArrowRight");
    assert.equal(Number(await globe.getAttribute("data-lon")), (Math.round(lon0) + 90) % 360);
    await gm.waitForTimeout(300);
    const after = (await pixelsOf(gm, globe)).centre.join(",");
    assert.notEqual(after, before, "turning the globe redraws it");
    // The Cutaway below names Earth too, from the kernel.
    await gm.waitForSelector("[data-cutaway]");
    await shot(gm, `globe-${name}`);

    // "Why?" for the climate: asked for, read from the kernel's one climate (W7a).
    const hashBefore = await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash");
    await gm.locator("[data-climate-toggle]").click();
    const why = gm.locator("[data-climate-why]");
    await why.waitFor({ timeout: 20000 });
    assert.equal(await why.getAttribute("data-climate-why"), "earth-like");
    assert.equal(await gm.locator("[data-climate-label]").innerText(), "Earth-like");
    assert.equal(await why.locator("[data-climate-belts] tbody tr").count(), 6, "six 30° belts");
    assert.match(await why.locator("[data-climate-belts]").innerText(), /Equator to 30° N\s+\d+ °C/);
    assert.ok((await why.locator("[data-climate-lines] li").count()) > 0, "the kernel's why lines");
    assert.ok((await why.locator("[data-climate-assumed] li").count()) > 0, "what it assumed");
    await why.scrollIntoViewIfNeeded();
    await shot(gm, `globe-climate-why-${name}`);
    await why.getByRole("button", { name: "Close the climate explanation" }).click();
    assert.equal(await why.count(), 0);
    assert.equal(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), hashBefore, "reading the climate never changes the state hash");

    // Phone: the screen menu reaches the Body screen.
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage();
    phone.on("pageerror", (e) => errors.push(e.message));
    await phone.goto(base + "#chart");
    await phone.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    assert.ok(await phone.locator(".rail").isVisible(), "the instruments show on a phone");
    await go(phone, "body");
    await phone.waitForSelector("[data-body]");
    await go(phone, "symbols");
    await phone.waitForSelector('.stage[data-screen="symbols"]');
    const wide = await phone.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(wide <= 390, `no sideways scroll on a phone: ${wide}`);
    await shot(phone, `globe-phone-${name}`);

    await browser.close();
    assert.deepEqual(errors, [], `${name}: page errors`);
    console.log(`globe e2e ${name}: ok (Earth ${water}% under water; tiles in ${built} ms)`);
  }
} finally {
  server.kill();
}
