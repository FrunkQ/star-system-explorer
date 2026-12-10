// ERISE3 in a real browser, against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/in-space.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// A moon's world (9 Dec 2026: the Moon's world view was its globe alone, so Earth could not be framed from it): the
// world rail's In space is the system's 3D view in True framed on the moon, with its planet drawn where it truly is
// (the rest of the system, ERISE1), a link that comes back to it, the object menu's Look at and a press on the planet without leaving it, and
// Sky from here from the moon itself, looking at its planet.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { view as pickView, way } from "./nav.mjs";
import { chromium, firefox, webkit, cli, collectErrors, settled, startAt, serve, shooter } from "./harness.mjs";
import { trueOnly } from "./true.mjs";

trueOnly();

const { screens, engines } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);
const TARN = "u:kestrel/sys:1/body:3";
const MOON = `${TARN}/body:0`;
const S3D = "[aria-roledescription='3D chart']";

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    collectErrors(gm, errors, "gm");
    await startAt(gm, base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    // The start: down to the moon's world (its Globe), through the door as a script would.
    assert.deepEqual(await gm.evaluate((m) => window.sse.drive("world", { address: m }), MOON), { status: "done" });
    await gm.waitForFunction(() => /~body$|\/[^/~]*$/.test(decodeURIComponent(location.hash)), null, { timeout: 10000 });
    // In space, pressed on the world rail.
    await way(gm, "In space");
    const view = gm.locator(S3D);
    await gm.waitForFunction(([s, m]) => document.querySelector(s)?.getAttribute("data-frame") === m, [S3D, MOON], { timeout: 30000 });
    assert.match(decodeURIComponent(await gm.evaluate(() => location.hash)), new RegExp(`^#chart/world/.*/${MOON}~system$`), "the place is the moon's In space");
    assert.equal(await gm.locator("[data-frame-chips]").getAttribute("data-style"), "3d", "In space turns a flat chart, and leaves any other style alone");
    await pickView(gm, "View style", "True");
    await gm.waitForFunction((s) => /(^| )Tarn:\d/.test(document.querySelector(s)?.getAttribute("data-rest") ?? ""), S3D, { timeout: 30000 });
    const rest = await view.getAttribute("data-rest");
    const px = Number(/(?:^| )Tarn:([\d.]+)/.exec(rest)[1]);
    assert.ok(px >= 4, `Tarn is drawn as a disc from its moon (${rest})`);
    await shot(gm, "erise3-in-space");
    // Look at Tarn from here, from the object menu: the camera turns, the frame and the scale stay.
    await view.evaluate((v, a) => v.dispatchEvent(new CustomEvent("sse:object-menu", { bubbles: true, detail: { address: a, x: 600, y: 400 } })), TARN);
    await gm.getByRole("menuitem", { name: /^Look at Tarn from here/ }).click();
    // The camera has turned and come to rest (the door's settled, DR3c; was a fixed half-second sleep).
    await settled(gm, "rest");
    assert.equal(await view.getAttribute("data-frame"), MOON, "the frame stays on the moon");
    assert.match(decodeURIComponent(await gm.evaluate(() => location.hash)), /^#chart\/world\/.*~system$/, "still In space at a world");
    await shot(gm, "erise3-look-at-tarn");
    // A press on Tarn where it is drawn (now at the line of sight) selects it and the frame stays on the moon (10 Dec
    // 2026, on the PC: a press, or a short drag that landed on it, framed Earth from the Moon).
    const [sx, sy] = (await view.getAttribute("data-sight")).split(",").map(Number);
    const box = await view.boundingBox();
    await gm.mouse.click(box.x + sx, box.y + sy);
    await gm.waitForFunction((t) => decodeURIComponent(location.hash).includes(`${t}~system`), TARN, { timeout: 5000 });
    await gm.waitForTimeout(800);
    assert.equal(await view.getAttribute("data-frame"), MOON, "a press on Tarn keeps the frame on the moon");
    // Sky from here, from the moon itself, looks at its planet.
    await gm.evaluate((m) => window.sse.drive("select", { address: m }), MOON);
    await way(gm, "Sky from here");
    await gm.waitForSelector(`.win[data-window='eye:${MOON}']`, { timeout: 30000 });
    assert.equal(await gm.locator("[data-target]").inputValue(), TARN, "from a moon the Window looks at its planet");
    await shot(gm, "erise3-sky-from-moon");
    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`${name}: a moon In space (its planet drawn, Look at keeps the frame) and Sky from here from the moon`);
  }
} finally {
  server.kill();
}
