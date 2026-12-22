// SL1 in a real browser, against the built shell (scripts/build-shell.sh first). Usage: node tests/ui/surface.e2e.mjs
// [chromium firefox webkit] [--screens <dir>]. Add the sample Sol, pick Earth, open Land: the world's map shows
// its landmarks; pressing one plans a descent with its verdict and dangers; Land plays the flown descent with the
// kernel's log beside it; Skip puts the camera on the ground; walking moves it; True, 3D and Wireframe all draw
// (Chart draws the ground as 3D's diagram); Take off returns to choosing. The Moon with a capsule is offered, failing, not refused.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more, view } from "./nav.mjs";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

const { screens, engines } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);
const style = async (page, label) => {
  await page.getByRole("group", { name: "View style" }).getByRole("button", { name: label, exact: true }).click();
};

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    collectErrors(gm, errors);
    if (process.env.SL_DEBUG) gm.on("console", (m) => m.type() !== "log" && console.log("console", m.type(), m.text().slice(0, 400)));
    await startAt(gm, base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await go(gm, "system");
    await more(gm, "Make a system");
    const dlg = gm.getByRole("dialog", { name: "Make a system" });
    await dlg.getByRole("tab", { name: "Import a V3 save" }).click();
    await dlg.getByRole("button", { name: "Try a sample save" }).click();
    await dlg.getByLabel("Import report").waitFor({ timeout: 8000 });
    await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
    await gm.locator('.area-chart .body[aria-label^="Earth"]').first().waitFor({ timeout: 15000 });
    await gm.locator('.area-chart .body[aria-label^="Earth"]').first().locator(".hit").click();
    await go(gm, "surface");

    // The map and its landmarks.
    await gm.waitForSelector("[data-surface] [data-landmark-row]", { timeout: 30000 });
    const rows = await gm.locator("[data-landmark-row]").count();
    assert.ok(rows >= 3, `landmarks listed: ${rows}`);
    assert.ok((await gm.locator("[data-landmark]").count()) >= 3, "landmarks pinned on the map");
    await shot(gm, "sl1-map");

    // A landmark on land: the highest peak.
    const land = gm.locator("[data-landmark-row^='peak']").first();
    await land.click();
    await gm.waitForSelector("[data-surface]:not([data-verdict=''])", { timeout: 15000 });
    const verdict = await gm.locator("[data-surface]").getAttribute("data-verdict");
    assert.ok(verdict, "a verdict");
    for (const k of ["slope", "roughness", "touchdown"]) assert.equal(await gm.locator(`[data-hazard='${k}']`).count(), 1, `${k} judged`);
    await shot(gm, "sl1-site");

    // Press anywhere: a spot inland on the largest continent. Where that is depends on the drawn world, so the press
    // goes where the kernel's own "largest continent" landmark is pinned (a press on the map there, not on the pin).
    const map = gm.locator("[data-site-map]");
    const big = await gm.locator("[data-landmark-row]", { hasText: "largest continent" }).first().getAttribute("data-landmark-row");
    const pinAt = await gm.locator(`[data-landmark='${big}']`).evaluate((b) => [parseFloat(b.style.left), parseFloat(b.style.top)]);
    const siteBefore = await gm.locator("[data-surface]").getAttribute("data-site");
    await map.evaluate((m, [px, py]) => {
      const r = m.getBoundingClientRect();
      m.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: r.left + (px / 100) * r.width, clientY: r.top + (py / 100) * r.height }));
    }, pinAt);
    const pressed = [90 - (180 * pinAt[1]) / 100, -180 + (360 * pinAt[0]) / 100];
    await gm.waitForFunction((b) => { const s = document.querySelector("[data-surface]")?.getAttribute("data-site"); return s && s !== b; }, siteBefore, { timeout: 15000 });
    {
      const [la, lo] = (await gm.locator("[data-surface]").getAttribute("data-site")).split(",").map(Number);
      assert.ok(Math.abs(la - pressed[0]) < 1 && Math.abs(lo - pressed[1]) < 1, `the press lands where pressed: ${la},${lo} vs ${pressed}`);
    }
    await gm.waitForSelector("[data-surface]:not([data-verdict=''])", { timeout: 15000 });

    // Land: the flown descent with the kernel's log, then skip to the ground.
    await gm.locator("[data-land]").click();
    await gm.waitForSelector("[data-surface][data-phase='flying']", { timeout: 30000 });
    await gm.waitForSelector("[data-surface]:not([data-tier=''])", { timeout: 20000 });
    await gm.waitForSelector("[data-descent-log]");
    await gm.waitForTimeout(3000);
    await shot(gm, "sl1-flying");
    await gm.waitForTimeout(6000);
    await shot(gm, "sl1-flying-low");
    await gm.locator("[data-skip]").click();
    await gm.waitForSelector("[data-surface][data-phase='down']");
    const floor = Number(await gm.locator("[data-surface]").getAttribute("data-floor-m"));
    assert.ok(floor > 50 && floor < 120, `the ground at the kernel's fact floor: ${floor} m`);
    // The 3D diagram is the kernel's ground alone; finer ground is drawn in True (GU2).
    assert.match(await gm.locator("[data-ground-note]").innerText(), /kernel's ground alone/);
    await gm.waitForTimeout(800);
    await shot(gm, "sl1-ground-3d");

    // Walk: forward moves the eye.
    const before = await gm.locator("[data-surface]").getAttribute("data-walk");
    await gm.locator("[data-ground]").focus();
    await gm.keyboard.down("ArrowUp");
    await gm.waitForTimeout(1200);
    await gm.keyboard.up("ArrowUp");
    const after = await gm.locator("[data-surface]").getAttribute("data-walk");
    assert.notEqual(after, before, `walking moves: ${before} -> ${after}`);
    // STG5b: a drag turns the head as a walker's does, through the one camera controller: dragging right looks right
    // (the compass heading grows by about 0.004 rad a pixel, 100 px about 23 degrees), and a drag never walks.
    const heading = async () => Number((await gm.locator("[data-surface-hud] span").first().innerText()).match(/(\d+)°/)[1]);
    const h0 = await heading();
    const gbox = await gm.locator("[data-ground]").boundingBox();
    await gm.mouse.move(gbox.x + gbox.width / 2, gbox.y + gbox.height / 2);
    await gm.mouse.down();
    await gm.mouse.move(gbox.x + gbox.width / 2 + 50, gbox.y + gbox.height / 2, { steps: 4 });
    await gm.mouse.move(gbox.x + gbox.width / 2 + 100, gbox.y + gbox.height / 2, { steps: 4 });
    await gm.mouse.up();
    await gm.waitForFunction((h) => { const t = document.querySelector("[data-surface-hud] span")?.textContent ?? ""; const m = t.match(/(\d+)°/); return m && Number(m[1]) !== h; }, h0, { timeout: 5000 });
    const turned = ((await heading()) - h0 + 360) % 360;
    assert.ok(turned > 18 && turned < 28, `a drag right of 100 px turns the walker right about 23 degrees: ${turned}`);
    assert.equal(await gm.locator("[data-surface]").getAttribute("data-walk"), after, "a drag never walks");

    // Every look draws.
    await style(gm, "True");
    await gm.waitForSelector("[data-surface][data-look='true']");
    // VP4 part 2b: True is placed on the land-true recipe (tier|level|rest|frames). This site has a moving sea, so the
    // view never rests here (sharpening at rest is checked on the finish itself, enlarge.e2e).
    await gm.waitForSelector("[data-surface] canvas[data-quality^='gpu-']", { timeout: 30000 });
    // The baked ground (GU2): levels below the fact floor round the eye, down to centimetres, named in the note.
    await gm.waitForFunction(() => Number(document.querySelector("[data-surface]")?.getAttribute("data-ground-levels")) >= 8, null, { timeout: 30000 });
    assert.match(await gm.locator("[data-ground-note]").innerText(), /down to \d+ cm round the eye/);
    // Then the kernel's ground character and landforms arrive (GU3's read) and the baked ground is made from them.
    await gm.waitForFunction(() => document.querySelector("[data-surface]")?.hasAttribute("data-ground-landforms"), null, { timeout: 30000 });
    assert.match(await gm.locator("[data-ground-note]").innerText(), /kernel's ground character sample by sample/);
    await gm.waitForTimeout(800);
    await shot(gm, "sl1-ground-true");
    await view(gm, "HUD", "On");
    await gm.waitForSelector("[data-surface-hud]");
    await gm.waitForTimeout(400);
    await shot(gm, "sl1-ground-true-hud");
    await view(gm, "HUD", "Off");
    await gm.locator("[data-hour]").fill("-5.5");
    await gm.waitForTimeout(500);
    await shot(gm, "sl1-ground-true-morning");
    // Night: the stars come out over the site and the eye opens up to see them (SL-night).
    await gm.waitForSelector("[data-surface]:not([data-stars='0'])", { timeout: 20000 }).catch(async (e) => { console.log(await gm.locator("[data-surface]").evaluateAll((l) => l.map((x) => x.outerHTML.slice(0, 600)))); throw e; });
    let darkest = { at: 0, exposure: 0 };
    for (let h = -12; h <= 12; h += 2) {
      // The slider is in the world's local hours (LR2).
      await gm.locator("[data-hour]").fill(String(h));
      await gm.waitForTimeout(150);
      const e = Number(await gm.locator("[data-surface]").getAttribute("data-exposure"));
      if (e > darkest.exposure) darkest = { at: h, exposure: e };
    }
    assert.ok(darkest.exposure > 600, `the eye opens up at night: exposure ${darkest.exposure}`);
    await gm.locator("[data-hour]").fill(String(darkest.at));
    await gm.waitForTimeout(600);
    // The sky arrives in steps, its faint stars last: 242 at first, 5064 some 15 s later on a fast machine (15 Dec 2026).
    await gm.waitForFunction(() => Number(document.querySelector("[data-surface]")?.getAttribute("data-stars")) > 500, null, { timeout: 60000 }).catch(() => {});
    const stars = Number(await gm.locator("[data-surface]").getAttribute("data-stars"));
    assert.ok(stars > 500, `stars over the site: ${stars}`);
    await shot(gm, "sl1-ground-true-night");
    // The band, the galaxies and the nebulae come after the stars, behind everything else (Alex, 22 Dec 2026: nebulae always).
    await gm.waitForSelector("[data-surface][data-nebulae]", { timeout: 240000 });
    await gm.waitForTimeout(600);
    await shot(gm, "y5q-ground-night-nebulae");
    // One light system (LT1): the walker's own lamp lights the ground at night; the eye settles on what it lights, so
    // the exposure falls from the starlit night's, and the lamp is drawn.
    // One press each way, toggled in the page: the picture runs on (the sea moves) and software GL on the CI runners takes
    // seconds a frame, which Playwright's check() waits on many times over.
    const carry = (on) => gm.locator("[data-carry-lamp]").evaluate((el, v) => { if (el.checked !== v) el.click(); }, on);
    await carry(true);
    // Software GL on the CI runners draws a True frame in seconds, so wait for the frame that takes up the lamp.
    await gm.waitForSelector("[data-surface][data-lamps-drawn='1']", { timeout: 60000 }).catch(async (e) => { console.log(await gm.locator("[data-surface]").evaluateAll((l) => l.map((x) => x.outerHTML.slice(0, 600)))); throw e; });
    await gm.waitForTimeout(600);
    const lit = Number(await gm.locator("[data-surface]").getAttribute("data-exposure"));
    assert.ok(lit < darkest.exposure, `the eye settles on the lamp-lit ground: exposure ${lit} after ${darkest.exposure}`);
    await shot(gm, "lt1-ground-true-night-lamp");
    await carry(false);
    await gm.locator("[data-hour]").fill("-5.25");
    await gm.locator("[data-drone]").check();
    await gm.waitForTimeout(500);
    await shot(gm, "sl1-ground-true-drone");
    await style(gm, "Wireframe");
    await gm.waitForSelector("[data-surface][data-look='wireframe']");
    await gm.waitForTimeout(500);
    await shot(gm, "sl1-ground-wireframe");
    // WF1 (megastructures design 13): each press on Wireframe while it is shown moves to the next look (Lines, Vector,
    // Flat, Flat lit), round to the first; the button and the ground say which.
    {
      const wf = gm.getByRole("group", { name: "View style" }).first().locator("button").nth(3);
      const order = ["lines", "vector", "flat", "flat-lit"];
      const first = await gm.locator("[data-surface]").getAttribute("data-wire");
      assert.ok(order.includes(first), `a look is named: ${first}`);
      let at = first;
      for (let i = 0; i < 4; i++) {
        await wf.click();
        at = order[(order.indexOf(at) + 1) % 4];
        await gm.waitForSelector(`[data-surface][data-wire='${at}']`, { timeout: 5000 });
        assert.match(await wf.innerText(), /^Wireframe \u00b7 (Lines|Vector|Flat|Flat lit)$/);
        await gm.waitForTimeout(400);
        await shot(gm, `wf-ground-${at}`);
      }
      assert.equal(at, first, "four presses come round to the look it started on");
    }
    await style(gm, "Chart");
    await gm.waitForSelector("[data-surface][data-look='3d']");
    await gm.locator("[data-take-off]").click();
    await gm.waitForSelector("[data-surface][data-phase='choose']");

    // A site link with Land open (found by the photoreal shoot): on the same world it is taken (the address bar,
    // written from the last landing between popstate and hashchange, used to send Land back there), and from another
    // world the new world draws (the drawing stayed bound to the old world's canvas, and the ground showed blank).
    const here = decodeURIComponent(await gm.evaluate(() => location.hash));
    const sys = here.match(/u:[^/~?]+\/sys:[^/~?]+/)[0];
    const earth = here.match(/u:[^/~?]+\/sys:[^/~?]+\/body:[^/~?]+/)[0];
    const link = (w, site) => `#chart/world/${encodeURIComponent(sys)}/${encodeURIComponent(w)}~surface?site=${site}`;
    const landHere = async () => {
      await gm.waitForSelector("[data-surface]:not([data-verdict=''])", { timeout: 30000 });
      await gm.locator("[data-land]").click();
      await gm.waitForSelector("[data-surface][data-phase='flying'], [data-surface][data-phase='down']", { timeout: 30000 });
      if (await gm.locator("[data-skip]").count()) await gm.locator("[data-skip]").click();
      await gm.waitForSelector("[data-surface][data-phase='down']", { timeout: 30000 });
    };
    await gm.evaluate((h) => (location.hash = h), link(earth, "12.5,77"));
    await gm.waitForFunction(() => document.querySelector("[data-surface]")?.getAttribute("data-site") === "12.50,77.00", null, { timeout: 30000 });
    await landHere();
    // Away to the world's Body screen and back by a link with a new site, as the shoot does.
    await gm.evaluate((h) => (location.hash = h), `#chart/world/${encodeURIComponent(sys)}/${encodeURIComponent(earth)}~body`);
    await gm.waitForTimeout(1500);
    await gm.evaluate((h) => (location.hash = h), link(earth, "-20.25,30.5"));
    await gm.waitForFunction(() => document.querySelector("[data-surface]")?.getAttribute("data-site") === "-20.25,30.50", null, { timeout: 30000 });
    // The sample's Moon, authored after the Sun and Earth.
    const other = earth.replace(/body:@2$/, "body:@3");
    await gm.evaluate((h) => (location.hash = h), link(other, "5,40"));
    await gm.waitForFunction(() => document.querySelector("[data-surface]")?.getAttribute("data-site") === "5.00,40.00", null, { timeout: 60000 });
    await landHere();

    assert.deepEqual(errors, [], `no page errors: ${errors.join("; ")}`);
    console.log(`${name}: surface ok (verdict ${verdict}, floor ${floor} m, walked ${before} -> ${after})`);
    await browser.close();
  }
} finally {
  server.kill();
}
